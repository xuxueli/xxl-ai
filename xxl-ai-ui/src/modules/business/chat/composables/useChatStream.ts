/**
 * 对话流式 composable：SSE 事件解析 + 断线自动续传 + 主动终止
 *
 * 发送/续传均返回可读流 reader，由本模块统一按 SSE 事件解析（stream/thinking/message/ping），
 * 中断时携带 msgId + lastEventId 自动续传（最多 3 次）；用户主动终止时不再续传。
 */
import modal from '@/utils/modal'
import { chatApi } from '../api'
import { t } from '@/i18n'
import type { SessionAttachment, SessionStatus } from '@/modules/business/session/types'

/** 流式增量回调 */
export type ChatStreamHandler = (text: string) => void

/** 工具调用事件回调（data 为 JSON 文本） */
export type ToolStreamHandler = (payload: string) => void

/** 流结束结果：正常结束 / 失败 / 续传耗尽 / 用户终止 */
export type ChatStreamResult = 'done' | 'error' | 'timeout' | 'stopped'

/** 会话状态事件负载 */
export interface SessionStatusPayload {
  sessionId: number
  status: SessionStatus
}

/** 会话状态事件回调 */
export type SessionStatusHandler = (payload: SessionStatusPayload) => void

/** 助手消息流标识回调 */
export type StreamIdHandler = (msgId: number) => void

/** 流状态：msgId 由 stream 事件回填，lastEventId 为已处理的结果流条目 */
interface ChatStreamState {
  msgId?: number
  lastEventId?: string
}

export function useChatStream() {
  /** 是否已被用户主动终止（终止后不再自动续传） */
  let stopped = false
  /** 当前流的取消控制器（终止时中断 fetch） */
  let controller: AbortController | null = null

  /**
   * 发送消息并流式接收：打开流 → 解析并自动续传
   */
  async function sendMessage(
    payload: {
      uuid: string
      visitorId: string
      sessionId: number
      content: string
      attachments: SessionAttachment[]
    },
    onThinking: ChatStreamHandler,
    onContent: ChatStreamHandler,
    onTool: ToolStreamHandler | undefined,
    onError?: (message: string) => void,
    onSession?: SessionStatusHandler,
    onStream?: StreamIdHandler
  ): Promise<ChatStreamResult> {
    stopped = false
    controller = new AbortController()
    const reader = await chatApi.sendStream(payload.uuid, payload.visitorId, payload.sessionId,
      payload.content, payload.attachments, controller.signal)
    if (!reader) {
      throw new Error('empty stream')
    }
    return streamWithResume(reader, {}, onThinking, onContent, onTool, onError, onSession, onStream, () => stopped, controller.signal)
  }

  /**
   * 续传生成中的助手消息：从结果流起点重放全部增量（用于刷新页面/切换对话后恢复生成）
   */
  async function resumeMessage(
    msgId: number,
    onThinking: ChatStreamHandler,
    onContent: ChatStreamHandler,
    onTool: ToolStreamHandler | undefined,
    onError?: (message: string) => void,
    onSession?: SessionStatusHandler,
    onStream?: StreamIdHandler
  ): Promise<ChatStreamResult> {
    if (!msgId) return 'timeout'
    stopped = false
    controller = new AbortController()
    const reader = await chatApi.resumeStream(msgId, undefined, controller.signal)
    if (!reader) return 'timeout'
    return streamWithResume(reader, { msgId }, onThinking, onContent, onTool, onError, onSession, onStream, () => stopped, controller.signal)
  }

  /**
   * 主动终止：标记不再续传并中断当前 fetch（后端终止由调用方经 stopStream 触发）
   */
  function stopMessage() {
    stopped = true
    controller?.abort()
    controller = null
  }

  return { sendMessage, resumeMessage, stopMessage }
}

/**
 * 读取流并断线自动续传：正常结束（done/error 终态事件）返回；中断则携 msgId + lastEventId 续传（最多 3 次）
 *
 * @param reader    初始流（发送或续传获得）
 * @param state     流状态（stream 事件回填 msgId，内容事件推进 lastEventId）
 * @param onError   错误回调（error 终态事件携带的错误信息）
 * @param isStopped 是否已被用户主动终止（终止即不再续传）
 * @param signal    取消信号（终止时中断 fetch）
 */
async function streamWithResume(
  reader: ReadableStreamDefaultReader<Uint8Array> | null,
  state: ChatStreamState,
  onThinking: ChatStreamHandler,
  onContent: ChatStreamHandler,
  onTool: ToolStreamHandler | undefined,
  onError: ((message: string) => void) | undefined,
  onSession: SessionStatusHandler | undefined,
  onStream: StreamIdHandler | undefined,
  isStopped: () => boolean,
  signal: AbortSignal
): Promise<ChatStreamResult> {
  let attempts = 0
  while (reader) {
    if (isStopped()) return 'stopped'
    let terminal: ChatStreamResult | null = null
    try {
      terminal = await readStream(reader, onThinking, onContent, onTool, onError, onSession, onStream, state)
    } catch (e) {
      // 网络中断：进入续传分支
      terminal = null
    }
    if (terminal) {
      // 正常终态：释放读锁，避免残留连接占用浏览器并发
      void reader.cancel().catch(() => {})
      return terminal
    }
    if (isStopped()) return 'stopped'
    // 未正常结束且已获得 msgId：携带断点续传（最多 3 次）
    if (!state.msgId || attempts >= 3) return 'timeout'
    attempts++
    await new Promise((resolve) => setTimeout(resolve, 500 * attempts))
    if (isStopped()) return 'stopped'
    try {
      const resumed = await chatApi.resumeStream(state.msgId, state.lastEventId, signal)
      if (!resumed) return 'timeout'
      reader = resumed
    } catch (e) {
      return 'timeout'
    }
  }
  return 'timeout'
}

/**
 * 流式读取：按 SSE 事件解析（stream=流标识，thinking=思考过程，message=回复内容，ping=心跳，
 * done=结束，error=错误），逐事件回调
 *
 * Spring SseEmitter 会将含换行的内容按行拆成多条 data: 行，同一事件内的 data: 内容必须以换行连接还原，
 * 否则多行/段落（如 ## 标题 + 正文）会被拼成单行，导致 markdown 实时渲染格式错乱（而刷新后从库中读取完整内容正常）。
 *
 * @returns 终态（done/error）；未收到终态返回 null，由调用方携带 state 续传
 */
async function readStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onThinking: ChatStreamHandler,
  onContent: ChatStreamHandler,
  onTool: ToolStreamHandler | undefined,
  onError: ((message: string) => void) | undefined,
  onSession: SessionStatusHandler | undefined,
  onStream: StreamIdHandler | undefined,
  state: ChatStreamState
): Promise<'done' | 'error' | null> {
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let eventName = 'message'
  // 当前事件 id（结果流条目，用于断线续传）
  let eventId = ''
  // 待拼装的事件数据（同一事件内的多条 data: 行）
  let dataLines: string[] = []

  /**
   * 取 SSE 字段值：冒号后的可选单个空格是字段分隔符，不属于内容
   * （Spring 7.1+ 的 SseEmitter 输出 `data: xxx`，直接 substring 会把空格拼进增量）
   */
  const fieldValue = (line: string, length: number): string => {
    const value = line.substring(length)
    return value.startsWith(' ') ? value.substring(1) : value
  }

  /** 派发单个事件：命中终态返回终态类型，终止读取 */
  const dispatch = (data: string): 'done' | 'error' | null => {
    // 终态事件（done/error）：后端专用事件名，不再混入内容通道
    if (eventName === 'done') {
      if (eventId) state.lastEventId = eventId
      return 'done'
    }
    if (eventName === 'error') {
      if (eventId) state.lastEventId = eventId
      modal.msgError(data || t('business.chat.failed'))
      onError?.(data)
      return 'error'
    }
    if (!data) return null
    if (eventName === 'stream') {
      state.msgId = Number(data)
      if (state.msgId) onStream?.(state.msgId)
      return null
    }
    if (eventName === 'ping') return null
    if (eventName === 'session') {
      try {
        const payload = JSON.parse(data) as SessionStatusPayload
        if (payload?.sessionId && payload.status) onSession?.(payload)
      } catch {
        // 忽略无法解析的会话状态
      }
      return null
    }
    if (eventName === 'thinking') {
      onThinking(data)
    } else if (eventName === 'tool') {
      onTool?.(data)
    } else {
      onContent(data)
    }
    // 仅内容事件推进断点，续传时从该 id 之后继续
    if (eventId) state.lastEventId = eventId
    return null
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    // 按 SSE 行切分（兼容 \r\n / \r / \n），末尾不完整行留在 buffer 下次拼接
    const lines = buffer.split(/\r\n|\r|\n/)
    buffer = lines.pop() || ''
    for (const line of lines) {
      // 空行为事件结束标志：拼装完整内容后统一派发
      if (line === '') {
        if (dataLines.length > 0) {
          const data = dataLines.join('\n')
          dataLines = []
          const terminal = dispatch(data)
          if (terminal) return terminal
        }
        eventId = ''
        continue
      }
      if (line.startsWith('event:')) {
        eventName = fieldValue(line, 6).trim()
        continue
      }
      if (line.startsWith('id:')) {
        eventId = fieldValue(line, 3).trim()
        continue
      }
      if (line.startsWith('data:')) {
        // 仅去掉字段分隔符空格，保留内容自身的前导空格与空行/缩进（多行内容由 join('\n') 还原）
        dataLines.push(fieldValue(line, 5))
        continue
      }
      // 忽略其它字段（retry / 注释行等）
    }
  }
  // 流结束兜底：派发未以空行收尾的残留数据（如最后一个事件未换行结尾）
  if (dataLines.length > 0) {
    return dispatch(dataLines.join('\n'))
  }
  return null
}
