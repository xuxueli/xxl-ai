<script setup lang="ts">
/*
 * 知识文档面板：上传、向量化、下载与删除。
 * @author xuxueli 2026-12-13
 */
import { computed, onMounted, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { formatLocaleDateTime } from '@modules/common/renderer/utils/format'
import { t } from '@modules/common/renderer/i18n'
import { DeskEmpty, DeskTooltip } from '@modules/common/renderer/components'
import { useKnowledgeStore } from '@modules/plugin/knowledge/renderer/store'
import { KNOWLEDGE_DOC_NAME_MAX_CHARS, KNOWLEDGE_DOC_STATUS, type KnowledgeDocDTO, type KnowledgeHit } from '@modules/plugin/knowledge/shared'

const props = defineProps<{ baseId: number }>()
const emit = defineEmits<{ back: [] }>()

const store = useKnowledgeStore()
const docs = ref<KnowledgeDocDTO[]>([])
const loading = ref(false)
const uploading = ref(false)
const vectorizingAll = ref(false)
const vectorizingId = ref(0)

/* 向量检测 */
const searchVisible = ref(false)
const searchQuery = ref('')
const searching = ref(false)
const searched = ref(false)
const searchHits = ref<KnowledgeHit[]>([])
const hitTipWidth = ref(0) /* 命中内容浮层宽度：跟随表格列宽 */

/* 文档名筛选 */
const docKeyword = ref('')
const filteredDocs = computed(() => {
  const query = docKeyword.value.trim().toLowerCase()
  if (!query) {
    return docs.value
  }
  return docs.value.filter((item) => item.name.toLowerCase().includes(query))
})

/* 编辑文档 */
const editVisible = ref(false)
const editSaving = ref(false)
const editForm = ref({ id: 0, name: '', content: '' })

const base = computed(() => store.bases.find((item) => item.id === props.baseId) ?? null)

/* 加载文档 */
async function loadDocs(): Promise<void> {
  loading.value = true
  try {
    docs.value = await api.knowledge.listDocs(props.baseId)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    loading.value = false
  }
}

/* 刷新文档与知识库文档数 */
async function refresh(): Promise<void> {
  await loadDocs()
  try {
    await store.loadBases()
  } catch {
    /* 文档数刷新失败不影响当前列表 */
  }
}

onMounted(() => {
  void refresh()
})

watch(
  () => props.baseId,
  () => {
    void refresh()
  }
)

/* 上传：系统对话框 + 主进程解析入库 */
async function onUpload(): Promise<void> {
  uploading.value = true
  try {
    const result = await api.knowledge.uploadDocs(props.baseId)
    if (result.docs.length > 0) {
      const suffix =
        result.failed.length > 0 ? t('knowledge.uploadFailedSuffix', [result.failed.length]) : ''
      ElMessage.success(t('knowledge.uploadDone', [result.docs.length, suffix]))
    }
    for (const item of result.failed) {
      ElMessage.error(t('knowledge.uploadFailedItem', [item.name, item.message]))
    }
    await refresh()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    uploading.value = false
  }
}

/* 单文档向量化 */
async function onVectorize(row: KnowledgeDocDTO): Promise<void> {
  try {
    await ElMessageBox.confirm(t('knowledge.vectorizeConfirm', [row.name]), t('knowledge.vectorize'), {
      type: 'info',
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel')
    })
  } catch {
    return
  }
  vectorizingId.value = row.id
  try {
    const updated = await api.knowledge.vectorizeDoc(props.baseId, row.id)
    ElMessage.success(t('knowledge.vectorizeOk', [updated.chunkCount]))
    await refresh()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
    await refresh()
  } finally {
    vectorizingId.value = 0
  }
}

/* 全库向量化 */
async function onVectorizeAll(): Promise<void> {
  try {
    await ElMessageBox.confirm(t('knowledge.vectorizeAllConfirm'), t('knowledge.vectorizeAll'), {
      type: 'info',
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel')
    })
  } catch {
    return
  }
  vectorizingAll.value = true
  try {
    const result = await api.knowledge.vectorizeBase(props.baseId)
    ElMessage.success(t('knowledge.vectorizeDone', [result.success, result.failed]))
    await refresh()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    vectorizingAll.value = false
  }
}

/* 打开知识库本地目录 */
async function onOpenDir(): Promise<void> {
  try {
    await api.knowledge.openBaseDir(props.baseId)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 打开向量检测 */
function onOpenSearch(): void {
  searchQuery.value = ''
  searchHits.value = []
  searched.value = false
  searchVisible.value = true
}

/* 执行向量检测 */
async function onSearch(): Promise<void> {
  const query = searchQuery.value.trim()
  if (!query) {
    ElMessage.warning(t('knowledge.error.searchRequired'))
    return
  }
  searching.value = true
  try {
    searchHits.value = await api.knowledge.search(props.baseId, query)
    searched.value = true
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    searching.value = false
  }
}

/* 命中内容浮层样式：宽度与所在表格列宽一致 */
const hitTipStyle = computed<CSSProperties>(() =>
  hitTipWidth.value > 0 ? { width: `${hitTipWidth.value}px` } : {}
)

/* 记录命中内容列宽（单元格含内边距，浮层同宽以对齐表格列） */
function syncHitTipWidth(event: MouseEvent): void {
  const cell = (event.currentTarget as HTMLElement).closest('.el-table__cell')
  hitTipWidth.value = cell ? Math.round(cell.getBoundingClientRect().width) : 0
}

/* 下载原文件 */
async function onDownload(row: KnowledgeDocDTO): Promise<void> {
  try {
    const file = await api.knowledge.downloadDoc(props.baseId, row.id)
    await api.shell.saveFile(file.path, file.name)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 打开编辑：读取含正文的文档详情 */
async function onEdit(row: KnowledgeDocDTO): Promise<void> {
  try {
    const detail = await api.knowledge.loadDoc(props.baseId, row.id)
    editForm.value = {
      id: detail.id,
      name: detail.name,
      content: detail.content
    }
    editVisible.value = true
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 保存编辑：正文变化时主进程会清空旧向量 */
async function onSaveEdit(): Promise<void> {
  if (!editForm.value.name.trim()) {
    ElMessage.warning(t('knowledge.error.docNameRequired'))
    return
  }
  if (!editForm.value.content.trim()) {
    ElMessage.warning(t('knowledge.error.contentRequired'))
    return
  }
  editSaving.value = true
  try {
    await api.knowledge.updateDoc(props.baseId, editForm.value.id, {
      name: editForm.value.name,
      content: editForm.value.content
    })
    ElMessage.success(t('knowledge.docUpdated'))
    editVisible.value = false
    await refresh()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    editSaving.value = false
  }
}

/* 行内「更多」菜单：低频操作收纳，避免一行堆叠四个文字按钮 */
function onRowCommand(command: string | number | object, row: KnowledgeDocDTO): void {
  if (command === 'edit') {
    onEdit(row)
  } else if (command === 'delete') {
    onDelete(row)
  }
}

/* 删除文档 */
async function onDelete(row: KnowledgeDocDTO): Promise<void> {
  try {
    await ElMessageBox.confirm(t('knowledge.deleteDocConfirm', [row.name]), t('knowledge.deleteDoc'), {
      type: 'warning',
      confirmButtonType: 'danger',
      confirmButtonText: t('common.delete'),
      cancelButtonText: t('common.cancel')
    })
  } catch {
    return
  }
  try {
    await api.knowledge.removeDocs(props.baseId, [row.id])
    ElMessage.success(t('knowledge.deleted'))
    await refresh()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 状态标签 */
function statusType(status: number): 'success' | 'danger' | 'info' {
  if (status === KNOWLEDGE_DOC_STATUS.vectorized) {
    return 'success'
  }
  return status === KNOWLEDGE_DOC_STATUS.failed ? 'danger' : 'info'
}

function statusLabel(status: number): string {
  if (status === KNOWLEDGE_DOC_STATUS.vectorized) {
    return t('knowledge.docStatusVectorized')
  }
  return status === KNOWLEDGE_DOC_STATUS.failed
    ? t('knowledge.docStatusFailed')
    : t('knowledge.docStatusUnprocessed')
}
</script>

<template>
  <div>
    <div class="doc-toolbar">
      <div class="doc-toolbar-left">
        <el-button @click="emit('back')">
          <el-icon><ArrowLeft /></el-icon>{{ t('knowledge.back') }}
        </el-button>
        <span class="doc-base-name">{{ base?.name ?? '' }}</span>
        <el-input
          v-model="docKeyword"
          class="doc-name-search"
          :placeholder="t('knowledge.docNamePlaceholder')"
          clearable
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <div class="doc-toolbar-actions">
        <el-button :loading="uploading" :disabled="vectorizingAll" @click="onUpload">
          <el-icon><UploadFilled /></el-icon>{{ uploading ? t('knowledge.uploading') : t('knowledge.upload') }}
        </el-button>
        <el-button @click="onOpenDir">
          <el-icon><FolderOpened /></el-icon>{{ t('knowledge.openDir') }}
        </el-button>
        <div class="doc-toolbar-group">
          <el-button
            :loading="vectorizingAll"
            :disabled="docs.length === 0 || uploading"
            @click="onVectorizeAll"
          >
            <el-icon><MagicStick /></el-icon>{{ t('knowledge.vectorize') }}
          </el-button>
          <el-button :disabled="docs.length === 0" @click="onOpenSearch">
            <el-icon><Search /></el-icon>{{ t('knowledge.vectorSearch') }}
          </el-button>
        </div>
      </div>
    </div>

    <el-table
      v-loading="loading"
      :data="filteredDocs"
      style="width: 100%"
      row-key="id"
    >
      <el-table-column :label="t('knowledge.docId')" width="90">
        <template #default="{ row }">{{ row.id }}</template>
      </el-table-column>
      <el-table-column
        :label="t('knowledge.fileName')"
        min-width="240"
        prop="name"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="doc-name">{{ row.name }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="t('knowledge.fileType')" width="90">
        <template #default="{ row }">
          <el-tag size="small" type="info">{{ row.fileType }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column :label="t('knowledge.docStatus')" width="110">
        <template #default="{ row }">
          <el-tag size="small" :type="statusType(row.status)">{{ statusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column :label="t('knowledge.chunkCount')" width="90">
        <template #default="{ row }">{{ row.chunkCount }}</template>
      </el-table-column>
      <el-table-column :label="t('knowledge.updateTime')" width="170">
        <template #default="{ row }">
          {{ formatLocaleDateTime(row.updateTime, '-') }}
        </template>
      </el-table-column>
      <el-table-column :label="t('common.actions')" width="200">
        <template #default="{ row }">
          <div class="desk-row-actions">
            <el-button
              text
              type="primary"
              :loading="vectorizingId === row.id"
              @click="onVectorize(row)"
            >
              {{ t('knowledge.vectorize') }}
            </el-button>
            <el-button text type="primary" @click="onDownload(row)">
              {{ t('knowledge.download') }}
            </el-button>
            <DeskTooltip :content="t('common.more')" placement="top">
              <el-dropdown trigger="click" @command="(command: string | number | object) => onRowCommand(command, row)">
                <button class="row-more-trigger" type="button" :aria-label="t('common.more')">
                  <el-icon><MoreFilled /></el-icon>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="edit">{{ t('knowledge.editDoc') }}</el-dropdown-item>
                    <el-dropdown-item command="delete" divided class="row-danger-item">
                      {{ t('common.delete') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </DeskTooltip>
          </div>
        </template>
      </el-table-column>
      <template #empty>
        <DeskEmpty :description="t('knowledge.docEmpty')" />
      </template>
    </el-table>

    <!-- 向量检测：输入问题查看命中分片 -->
    <el-dialog
      v-model="searchVisible"
      :title="t('knowledge.vectorSearch')"
      width="1080px"
      class="knowledge-search-dialog"
      append-to-body
      destroy-on-close
    >
      <div class="search-bar">
        <el-input
          v-model="searchQuery"
          :placeholder="t('knowledge.searchQueryPlaceholder')"
          clearable
          @keyup.enter="onSearch"
        />
        <el-button type="primary" :loading="searching" @click="onSearch">
          <el-icon><Search /></el-icon>{{ t('knowledge.search') }}
        </el-button>
      </div>
      <el-table
        v-loading="searching"
        :data="searchHits"
        max-height="420"
        style="width: 100%"
      >
        <el-table-column :label="t('knowledge.docId')" width="90" prop="docId" />
        <el-table-column :label="t('knowledge.fileName')" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">{{ row.docName }}</template>
        </el-table-column>
        <el-table-column :label="t('knowledge.chunkIndex')" width="80" prop="chunkIndex" />
        <el-table-column :label="t('knowledge.score')" width="100">
          <template #default="{ row }">{{ Number(row.score).toFixed(4) }}</template>
        </el-table-column>
        <el-table-column :label="t('knowledge.hitContent')" min-width="480">
          <template #default="{ row }">
            <el-tooltip
              placement="top-start"
              effect="light"
              popper-class="desk-text-popper"
              :popper-style="hitTipStyle"
              :show-after="200"
              :enterable="true"
            >
              <span class="hit-text" @mouseenter="syncHitTipWidth($event)">{{ row.text }}</span>
              <template #content>
                <div class="desk-text-content">{{ row.text }}</div>
              </template>
            </el-tooltip>
          </template>
        </el-table-column>
        <template #empty>
          <DeskEmpty
            :description="searched ? t('knowledge.searchEmpty') : t('knowledge.vectorSearchTip')"
            :size="60"
          />
        </template>
      </el-table>
    </el-dialog>

    <!-- 编辑文档：右侧抽屉，正文输入框占满剩余高度 -->
    <el-drawer
      v-model="editVisible"
      :title="t('knowledge.editDocTitle')"
      size="720px"
      append-to-body
      class="knowledge-doc-edit-drawer"
    >
      <el-form label-position="top" class="edit-form">
        <el-form-item :label="t('knowledge.fileName')" required>
          <el-input v-model="editForm.name" :maxlength="KNOWLEDGE_DOC_NAME_MAX_CHARS" show-word-limit />
        </el-form-item>
        <el-form-item :label="t('knowledge.docContent')" required class="content-item">
          <div class="content-editor">
            <el-input
              v-model="editForm.content"
              type="textarea"
              class="content-input"
              :placeholder="t('knowledge.docContentPlaceholder')"
            />
            <span class="content-count">{{ t('knowledge.charCount', [editForm.content.length]) }}</span>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="editSaving" @click="onSaveEdit">
          {{ t('common.save') }}
        </el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
.doc-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.doc-toolbar-left,
.doc-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.doc-base-name {
  font-weight: 600;
  color: var(--desk-text);
}

/* 低频操作组：与主操作按钮之间留分隔间距 */
.doc-toolbar-group {
  display: flex;
  align-items: center;
  padding-left: 8px;
  margin-left: 4px;
  border-left: 1px solid var(--desk-divider);
}

.doc-name-search {
  width: 240px;
  margin-left: 4px;
}

.doc-name {
  font-weight: 500;
  color: var(--desk-text);
}

/* 编辑抽屉：表单撑满主体，正文输入框占满剩余高度 */
:global(.knowledge-doc-edit-drawer .el-drawer__body) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.edit-form {
  display: flex;
  flex: 1;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.content-item {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 320px;
  margin-bottom: 0;
}

.content-item :deep(.el-form-item__content) {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: stretch;
  min-height: 0;
}

.content-input {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

/* 正文容器：承载输入框与右下角字数 */
.content-editor {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.content-count {
  align-self: flex-end;
  margin-top: 4px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 1.4;
}

.content-input :deep(.el-textarea) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.content-input :deep(.el-textarea__inner) {
  flex: 1;
  height: auto;
  min-height: 320px;
  resize: none;
}

/* 向量检测：查询栏（输入框占 70%，按钮紧随其后） */
.search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.search-bar :deep(.el-input) {
  flex: 0 0 70%;
  width: 70%;
}

/* 向量检测弹窗：字体与文档管理表格一致（弹层挂到 body，需全局声明） */
:global(.knowledge-search-dialog) {
  max-width: 92vw;
}

/* 命中内容：单行截断，悬浮框限宽滚动 */
.hit-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
