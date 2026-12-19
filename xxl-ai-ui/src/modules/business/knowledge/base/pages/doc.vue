<!--
  KnowledgeDoc（知识文档）
  知识库文档管理：粘贴文本 / 上传 doc·docx·ppt·pptx·pdf·txt·md / 下载原文件 / 向量化 / 向量检索 / 删除
-->
<template>
  <div class="app-container">
    <div class="content-inner">
      <!-- 搜索栏 -->
      <el-form :model="queryParams" ref="queryRef" :inline="true" label-width="auto" v-show="table.showSearch">
        <el-form-item :label="t('business.knowledge.name')">
          <el-input :model-value="baseName" readonly style="width: 220px" />
        </el-form-item>
        <el-form-item :label="t('business.knowledge.docName')" prop="name">
          <el-input
            v-model="queryParams.name"
            :placeholder="t('common.inputPlaceholder', [t('business.knowledge.docName')])"
            clearable
            style="width: 220px"
            @keyup.enter="handleQuery"
          />
        </el-form-item>
        <el-form-item :label="t('common.status')" prop="status">
          <el-select v-model="queryParams.status" :placeholder="t('common.selectPlaceholder')" clearable style="width: 140px">
            <el-option :label="t('common.all')" :value="-1" />
            <el-option v-for="item in docStatusOptions" :key="item.code" :label="item.title" :value="item.code" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" icon="Search" @click="handleQuery">{{ t('common.search') }}</el-button>
          <el-button icon="Refresh" @click="resetQuery">{{ t('common.reset') }}</el-button>
        </el-form-item>
      </el-form>

      <!-- 操作按钮 -->
      <el-row :gutter="10" class="mb8">
        <el-col :span="1.5">
          <el-upload
            multiple
            :show-file-list="false"
            :accept="DOC_FILE_ACCEPT"
            :before-upload="handleBeforeUpload"
            :http-request="handleUpload"
            :disabled="uploading"
          >
            <el-button type="primary" plain icon="Upload" :loading="uploading" v-hasPermi="['knowledge:doc']">{{
              t('business.knowledge.docUpload')
            }}</el-button>
          </el-upload>
        </el-col>
        <el-col :span="1.5">
          <el-button type="primary" plain icon="Plus" @click="openCreateForm" v-hasPermi="['knowledge:doc']">{{
            t('common.titleAdd', [t('business.knowledge.doc')])
          }}</el-button>
        </el-col>
        <el-col :span="1.5">
          <el-button type="success" plain icon="Edit" :disabled="table.single" @click="openEditForm()" v-hasPermi="['knowledge:doc']">
            {{ t('common.modify') }}
          </el-button>
        </el-col>
        <el-col :span="1.5">
          <el-button type="danger" plain icon="Delete" :disabled="table.multiple" @click="removeDoc()" v-hasPermi="['knowledge:doc']">
            {{ t('common.delete') }}
          </el-button>
        </el-col>
        <el-col :span="1.5">
          <el-divider direction="vertical" class="toolbar-divider" />
        </el-col>
        <el-col :span="1.5">
          <el-button type="warning" plain icon="MagicStick" :disabled="table.multiple" @click="handleVectorize()" v-hasPermi="['knowledge:doc']">
            {{ t('business.knowledge.docVectorize') }}
          </el-button>
        </el-col>
        <el-col :span="1.5">
          <el-button type="warning" plain icon="MagicStick" @click="handleVectorizeAll" v-hasPermi="['knowledge:doc']">
            {{ t('business.knowledge.docVectorizeAll') }}
          </el-button>
        </el-col>
        <el-col :span="1.5">
          <el-button type="info" plain icon="Search" @click="openSearch" v-hasPermi="['knowledge:doc']">{{ t('business.knowledge.search') }}</el-button>
        </el-col>
        <RightToolbar v-model:showSearch="table.showSearch" @queryTable="getList" />
      </el-row>

      <!-- 文档列表 -->
      <el-table v-loading="table.loading" :data="table.list" @selection-change="syncSelection">
        <el-table-column type="selection" width="45" align="center" />
        <el-table-column :label="t('common.id')" align="center" prop="id" width="80" />
        <el-table-column :label="t('business.knowledge.docName')" align="left" min-width="2.5" :show-overflow-tooltip="true">
          <template #default="scope">{{ docDisplayName(scope.row) }}</template>
        </el-table-column>
        <el-table-column :label="t('business.knowledge.docFileType')" align="center" width="100">
          <template #default="scope">
            <el-tag v-if="scope.row.fileType" type="info" size="small">{{ scope.row.fileType }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.knowledge.docStatus')" align="center" min-width="1">
          <template #default="scope">
            <el-tag :type="docStatusType(scope.row.status)">
              {{ enumTitle(docStatusOptions, scope.row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.knowledge.docChunks')" align="center" prop="chunkCount" min-width="1" />
        <el-table-column :label="t('common.createTime')" align="center" min-width="2">
          <template #default="scope">
            <span>{{ scope.row.addTime }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('common.operation')" align="left" width="320" class-name="small-padding fixed-width">
          <template #default="scope">
            <el-button link type="primary" icon="MagicStick" @click="handleVectorize(scope.row)" v-hasPermi="['knowledge:doc']">{{
              t('business.knowledge.docVectorize')
            }}</el-button>
            <el-button link type="primary" icon="Download" v-if="scope.row.fileType" @click="handleDownload(scope.row)" v-hasPermi="['knowledge:doc']">{{
              t('business.knowledge.docDownload')
            }}</el-button>
            <el-button link type="primary" icon="Edit" @click="openEditForm(scope.row)" v-hasPermi="['knowledge:doc']">{{
              t('common.modify')
            }}</el-button>
            <el-button link type="primary" icon="Delete" @click="removeDoc(scope.row)" v-hasPermi="['knowledge:doc']">{{
              t('common.delete')
            }}</el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <Pagination
        v-show="table.total > 0"
        :total="table.total"
        v-model:page="queryParams.pageNum"
        v-model:limit="queryParams.pageSize"
        @pagination="getList"
      />
    </div>

    <!-- 添加或修改文档对话框 -->
    <el-dialog :title="formState.title" v-model="formState.visible" width="1000px" append-to-body :close-on-click-modal="false" @closed="resetForm">
      <el-form ref="formRef" :model="formState.form" :rules="formState.rules" label-width="90px">
        <el-form-item :label="t('business.knowledge.docName')" prop="name">
          <el-input v-model="formState.form.name" maxlength="200" />
        </el-form-item>
        <el-form-item :label="t('business.knowledge.docContent')" prop="content">
          <div class="doc-content-wrapper">
            <el-input
              v-model="formState.form.content"
              type="textarea"
              :rows="20"
              class="doc-content-input"
              :placeholder="t('business.knowledge.docContentPlaceholder')"
              maxlength="16777215"
            />
            <div class="doc-content-count">
              {{ t('business.knowledge.docContentCount', [(formState.form.content ?? '').length]) }}
            </div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button type="primary" @click="saveForm">{{ t('modal.confirmButton') }}</el-button>
          <el-button @click="closeForm">{{ t('modal.cancelButton') }}</el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 向量检索对话框 -->
    <el-dialog :title="t('business.knowledge.searchTitle', [baseName])" v-model="search.visible" width="960px" append-to-body>
      <div class="search-bar">
        <span class="search-label">{{ t('business.knowledge.searchQuery') }}</span>
        <el-input
          v-model="search.query"
          :placeholder="t('business.knowledge.searchQueryPlaceholder')"
          clearable
          class="search-query-input"
          @keyup.enter="handleSearchSubmit"
        />
        <el-button type="primary" icon="Search" :loading="search.loading" @click="handleSearchSubmit">{{
          t('business.knowledge.search')
        }}</el-button>
      </div>
      <el-table v-loading="search.loading" :data="search.list" max-height="380">
        <el-table-column :label="t('business.knowledge.docId')" align="center" width="80">
          <template #default="scope">{{ scope.row.docId }}</template>
        </el-table-column>
        <el-table-column :label="t('business.knowledge.score')" align="center" width="110">
          <template #default="scope">
            <el-tag>{{ Number(scope.row.score).toFixed(4) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('business.knowledge.hitContent')"
          align="left"
          min-width="520"
          :show-overflow-tooltip="{ popperClass: 'rag-hit-tooltip' }"
        >
          <template #default="scope">{{ scope.row.text }}</template>
        </el-table-column>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'KnowledgeDoc' })
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { t } from '@/i18n'
import { Pagination, RightToolbar } from '@/components'
import { enumTitle, useEnumOption } from '@/composables/useEnumOption'
import { download } from '@/utils/download'
import modal from '@/utils/modal'
import { knowledgeDocApi } from '@/modules/business/knowledge/doc/api'
import { knowledgeBaseApi } from '@/modules/business/knowledge/base/api'
import type { KnowledgeDoc, KnowledgeDocForm, KnowledgeDocQuery } from '@/modules/business/knowledge/doc/types'
import type { KnowledgeHit } from '@/modules/business/knowledge/base/types'
import type { FormInstance, UploadRequestOptions } from 'element-plus'
import type { FormState, TableState } from '@/types'

const route = useRoute()

/** 支持的知识文档后缀（与后端 DocFileTypeEnum 保持一致） */
const DOC_FILE_TYPES = ['doc', 'docx', 'ppt', 'pptx', 'pdf', 'txt', 'md']
const DOC_FILE_ACCEPT = DOC_FILE_TYPES.map((ext) => `.${ext}`).join(',')

// ---------------------- 响应式数据 ----------------------

const queryRef = ref<FormInstance>() /* 搜索栏表单 */
const formRef = ref<FormInstance>() /* 编辑表单 ref */
const baseId = ref<number>(Number((route.query.baseId as string) ?? 0))
const baseName = ref<string>('') /* 知识库名称（按 baseId 加载） */
const uploadingCount = ref(0) /* 批量上传在途文件数 */
const uploading = computed(() => uploadingCount.value > 0)
const uploadResult = ref({ success: 0, fail: 0 }) /* 当前批次上传成功/失败计数 */
const { DocStatusEnum: docStatusOptions } = useEnumOption('DocStatusEnum')

const queryParams = ref<KnowledgeDocQuery>({ pageNum: 1, pageSize: 10, baseId: baseId.value, name: undefined, status: -1 })

const table = ref<TableState<KnowledgeDoc>>({ list: [], total: 0, loading: true, showSearch: true, ids: [], single: true, multiple: true })

const search = ref({
  visible: false,
  query: '',
  list: [] as KnowledgeHit[],
  loading: false
})

// 编辑表单默认值：新增初始值与每次重置共用
const FORM_DEFAULTS: Readonly<KnowledgeDocForm> = { baseId: baseId.value, chunkCount: 0, status: 0 }

const formState = ref<FormState<KnowledgeDocForm>>({
  visible: false,
  title: '',
  form: { ...FORM_DEFAULTS },
  rules: {
    name: [{ required: true, message: t('common.requiredMsg', [t('business.knowledge.docName')]), trigger: 'blur' }],
    content: [{ required: true, message: t('common.requiredMsg', [t('business.knowledge.docContent')]), trigger: 'blur' }]
  }
})

// ---------------------- 状态展示 ----------------------

/** 文档名称展示：不包含文件后缀（兼容历史上带后缀的名称） */
function docDisplayName(row: KnowledgeDoc) {
  const name = row.name ?? ''
  const dot = name.lastIndexOf('.')
  if (dot > 0 && DOC_FILE_TYPES.includes(name.slice(dot + 1).toLowerCase())) {
    return name.slice(0, dot)
  }
  return name
}

function docStatusType(status?: number) {
  return status === 1 ? 'success' : status === 2 ? 'danger' : 'info'
}

// ---------------------- 分页检索 ----------------------

function getList() {
  table.value.loading = true
  knowledgeDocApi
    .pageList(queryParams.value)
    .then((response) => {
      table.value.list = response.data.data
      table.value.total = response.data.total
    })
    .catch(() => {
      // 错误已由请求层提示，继续走到 finally 复位 loading
    })
    .finally(() => {
      table.value.loading = false
    })
}

// ---------------------- 数据操作（增删改） ----------------------

/** 重置编辑表单：重置表单数据为默认值 + 清除校验状态 */
function resetForm() {
  formState.value.form = { ...FORM_DEFAULTS }
  formRef.value?.clearValidate()
}
function handleQuery() {
  queryParams.value.pageNum = 1
  getList()
}
function resetQuery() {
  queryRef.value?.resetFields()
  handleQuery()
}
function syncSelection(selection: KnowledgeDoc[]) {
  table.value.ids = selection.map((i) => i.id as number)
  table.value.single = selection.length !== 1
  table.value.multiple = !selection.length
}
function openCreateForm() {
  resetForm()
  formState.value.visible = true
  formState.value.title = t('common.titleAdd', [t('business.knowledge.doc')])
}
function openEditForm(row?: KnowledgeDoc) {
  const id = row ? row.id : table.value.ids[0]
  if (id == null) return
  resetForm()
  knowledgeDocApi
    .load(id)
    .then((response) => {
      if (!response.data) return
      const current = response.data
      formState.value.form = {
        id: current.id,
        baseId: baseId.value,
        name: docDisplayName(current),
        content: current.content,
        chunkCount: current.chunkCount,
        status: current.status ?? 0
      }
      formState.value.visible = true
      formState.value.title = t('common.titleEdit', [t('business.knowledge.doc')])
    })
    .catch(() => {})
}
function removeDoc(row?: KnowledgeDoc) {
  const ids = row ? (row.id != null ? [row.id] : []) : table.value.ids
  if (ids.length === 0) return
  const confirmText = row
    ? t('business.knowledge.confirmDeleteDoc', [docDisplayName(row) || String(row.id)])
    : t('business.knowledge.confirmBatchDeleteDoc', [ids.length])
  modal
    .confirm(confirmText)
    .then(() => knowledgeDocApi.delete(ids))
    .then(() => {
      if (table.value.list.length === ids.length && queryParams.value.pageNum > 1) {
        queryParams.value.pageNum -= 1
      }
      getList()
      modal.msgSuccess(t('common.deleteSuccess'))
    })
    .catch(() => {})
}
function saveForm() {
  formRef.value?.validate((valid) => {
    if (!valid) return
    const isEdit = formState.value.form.id != null
    const request = isEdit ? knowledgeDocApi.update(formState.value.form) : knowledgeDocApi.insert(formState.value.form)
    request
      .then(() => {
        modal.msgSuccess(t(isEdit ? 'common.updateSuccess' : 'common.addSuccess'))
        closeForm()
        getList()
      })
      .catch(() => {})
  })
}
function closeForm() {
  formState.value.visible = false
}

// ---------------------- 上传 / 向量化 ----------------------

/** 上传前校验：仅允许 doc/docx/ppt/pptx/pdf/txt/md 且不超 20MB */
function handleBeforeUpload(file: File): boolean {
  const ext = (file.name.toLowerCase().match(/\.(\w+)$/) || [])[1]
  if (!ext || !DOC_FILE_TYPES.includes(ext)) {
    modal.msgError(t('business.knowledge.docUploadTypeTip'))
    return false
  }
  if (file.size > 20 * 1024 * 1024) {
    modal.msgError(t('business.knowledge.docUploadSizeTip'))
    return false
  }
  return true
}

/** 文件上传（自定义 http-request，支持多文件选中后逐个上传，全部完成后汇总提示并刷新列表） */
async function handleUpload(options: UploadRequestOptions) {
  if (!baseId.value) {
    modal.msgError(t('business.knowledge.searchRequired'))
    return
  }
  uploadingCount.value += 1
  try {
    await knowledgeDocApi.upload(baseId.value, options.file as File)
    uploadResult.value.success += 1
  } catch {
    uploadResult.value.fail += 1
  } finally {
    uploadingCount.value -= 1
    // 当前批次全部结束：汇总结果并刷新列表
    if (uploadingCount.value === 0) {
      const { success, fail } = uploadResult.value
      uploadResult.value = { success: 0, fail: 0 }
      if (fail > 0) {
        modal.msgWarning(t('business.knowledge.docUploadDone', [success, fail]))
      } else if (success > 1) {
        modal.msgSuccess(t('business.knowledge.docUploadDone', [success, fail]))
      } else {
        modal.msgSuccess(t('common.addSuccess'))
      }
      getList()
    }
  }
}

/** 下载原文件：文件名取文档名称（后端统一枚举后缀） */
function handleDownload(row: KnowledgeDoc) {
  if (row.id == null || !row.fileType) return
  download('/knowledge/doc/download', { id: row.id }, row.name ?? `document.${row.fileType}`)
}

/** 向量化：分片 → 嵌入 → 写 Milvus（支持勾选多条批量向量化） */
function handleVectorize(row?: KnowledgeDoc) {
  const raw = row?.id ?? table.value.ids
  const ids = Array.isArray(raw) ? raw : [raw]
  if (ids.length === 0) return
  modal
    .confirm(t('business.knowledge.vectorizeConfirm'))
    .then(async () => {
      let success = 0
      let fail = 0
      for (const id of ids) {
        try {
          await knowledgeDocApi.vectorize(id)
          success++
        } catch (e) {
          fail++
        }
      }
      return { success, fail }
    })
    .then(({ success, fail }) => {
      modal.msgSuccess(t('business.knowledge.vectorizeDone', [success, fail]))
      getList()
    })
    .catch(() => {})
}

/** 整个知识库批量向量化 */
function handleVectorizeAll() {
  if (!baseId.value) return
  modal
    .confirm(t('business.knowledge.vectorizeAllConfirm'))
    .then(() => knowledgeDocApi.vectorizeAll(baseId.value))
    .then((res) => {
      modal.msgSuccess(res.msg)
      getList()
    })
    .catch(() => {})
}

// ---------------------- 向量检索 ----------------------

/** 打开向量检索弹窗（检索当前知识库全量文档） */
function openSearch() {
  search.value.visible = true
  search.value.query = ''
  search.value.list = []
}
function handleSearchSubmit() {
  if (!search.value.query) {
    modal.msgWarning(t('business.knowledge.searchRequired'))
    return
  }
  search.value.loading = true
  knowledgeBaseApi
    .search(baseId.value, search.value.query)
    .then((response) => {
      search.value.list = response.data
      search.value.loading = false
    })
    .catch(() => {
      search.value.loading = false
    })
}

// ---------------------- 页面初始化 ----------------------

/** 加载知识库名称（只读展示与检索弹窗标题） */
function loadBase() {
  knowledgeBaseApi
    .load(baseId.value)
    .then((response) => {
      baseName.value = response.data?.name ?? ''
    })
    .catch(() => {})
}

getList()
loadBase()
</script>

<style scoped>
.toolbar-divider {
  height: 28px;
  margin: 0 2px;
  vertical-align: middle;
}
.search-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  margin-bottom: 12px;
}
.search-label {
  flex: none;
  font-size: 14px;
  color: var(--el-text-color-regular);
}
.search-query-input {
  flex: none;
  width: 50%;
}
.doc-content-wrapper {
  width: 100%;
}
.doc-content-input :deep(.el-textarea__inner) {
  max-height: 52vh;
  overflow-y: auto;
}
.doc-content-count {
  margin-top: 4px;
  text-align: right;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
:global(.rag-hit-tooltip) {
  max-width: 600px;
  line-height: 1.6;
  white-space: normal;
  word-break: break-word;
}
</style>