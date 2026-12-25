import type { Preset, PresetInput } from './presets'
import type {
  ExportFormat,
  ExamCountdown,
  LocalPrefs,
  ViewerMaterial,
  MaterialNote,
  NewNote,
  NoteColour,
  ExplainRequest,
  ExplainStatus,
  SearchHit,
  MistakeExplanation,
  PackScope,
  PackMade,
  StudyPack,
  StudyPackRow,
  CramRequest,
  CramStatus,
  ModuleSettings,
  StartSetRequest,
  StudyOverview,
  ImportFile,
  ImportPreviewRequest,
  AiModel,
  ClaudeStatus,
  McpPermissions,
  QuizDraftRow,
  AiStatus,
  MaterialRow,
  GenerateRequest,
  GenerateResult,
  SourceFile,
  AnswerRequest,
  AttemptListRow,
  AttemptResult,
  ClaudeMarkResult,
  AttemptSession,
  BootState,
  Dashboard,
  StudyStats,
  DataInfo,
  DateRange,
  FolderInspection,
  HistoryFilter,
  ImportPreview,
  ImportRequest,
  ImportResult,
  ModuleDetail,
  ModuleInput,
  ModuleRow,
  QuestionFeedback,
  QuizDetail,
  RestoreCheck,
  StartAttemptRequest,
  SyncCopy,
  SyncStatus,
  ThemePreference,
  TickRequest,
  UpdateInfo,
  MatchAnswerRequest,
  QuizSettings,
  UpdateProgress
} from './types'

/**
 * Every IPC channel, its request payload and its response.
 * The preload exposes exactly these, and the main process validates each payload.
 */
export interface IpcContract {
  'app:boot': [void, BootState]
  'app:version': [void, string]
  'app:openReleases': [void, void]
  'app:setTitleBarTheme': [{ dark: boolean }, void]
  'app:systemDark': [void, boolean]

  'setup:inspectDefault': [void, FolderInspection]
  'setup:pickFolder': [void, FolderInspection | null]
  'setup:create': [{ token: string }, BootState]
  'setup:useExisting': [{ token: string }, BootState]
  'setup:retry': [void, BootState]
  'setup:locate': [void, FolderInspection | null]

  'modules:list': [{ includeArchived: boolean }, ModuleRow[]]
  'modules:create': [ModuleInput, ModuleRow]
  'modules:update': [{ id: number; input: ModuleInput }, ModuleRow]
  'modules:archive': [{ id: number; archived: boolean }, void]
  'modules:delete': [{ id: number; confirmName: string }, void]
  'modules:detail': [{ id: number }, ModuleDetail]
  'modules:settings': [{ id: number; settings: Partial<Pick<ModuleSettings, 'preset' | 'topics'>> }, ModuleSettings]
  'exams:upcoming': [void, ExamCountdown[]]
  'exams:of': [{ id: number }, ExamCountdown | null]
  'exams:set': [{ id: number; date: string | null }, ExamCountdown | null]
  'presets:list': [void, Preset[]]
  'presets:save': [{ id: string | null; preset: PresetInput }, Preset]
  'presets:delete': [{ id: string }, void]
  'modules:study': [{ id: number }, StudyOverview]

  'quizzes:detail': [{ id: number }, QuizDetail]
  'quizzes:rename': [{ id: number; title: string; description: string | null }, void]
  'quizzes:settings': [{ id: number; settings: QuizSettings }, void]
  'quizzes:archive': [{ id: number; archived: boolean }, void]
  'quizzes:delete': [{ id: number }, void]
  'quizzes:all': [void, { id: number; title: string; moduleId: number }[]]

  /** A CSV (with any images beside it that it refers to) or a .zip of a CSV and its images. */
  'import:pickFile': [void, ImportFile | null]
  /** Unpack a .zip dropped on the import page. */
  'import:openZip': [{ filename: string; bytes: Uint8Array }, ImportFile]
  'import:preview': [ImportPreviewRequest, ImportPreview]
  'import:commit': [ImportRequest, ImportResult]
  'import:sample': [void, ImportResult & { moduleId: number }]

  'attempts:start': [StartAttemptRequest, AttemptSession]
  'attempts:session': [{ id: number }, AttemptSession]
  'attempts:answer': [AnswerRequest, void]
  'attempts:answerMatch': [MatchAnswerRequest, void]
  'attempts:reveal': [{ attemptId: number; questionId: number }, QuestionFeedback]
  'attempts:flag': [{ attemptId: number; questionId: number; flagged: boolean }, void]
  'attempts:tick': [TickRequest, void]
  'attempts:submit': [{ id: number }, AttemptResult]
  'attempts:abandon': [{ id: number }, void]
  'attempts:result': [{ id: number }, AttemptResult]
  'attempts:inProgress': [void, AttemptListRow[]]
  'attempts:startSet': [StartSetRequest, AttemptSession]
  'cram:start': [CramRequest, AttemptSession]
  'cram:next': [{ attemptId: number }, AttemptSession]
  'cram:status': [{ attemptId: number }, CramStatus]

  'stats:dashboard': [{ moduleId: number | null; range: DateRange }, Dashboard]
  'stats:study': [{ moduleId: number | null }, StudyStats]
  'history:list': [HistoryFilter, AttemptListRow[]]
  'history:export': [HistoryFilter, { saved: boolean; path?: string; rows?: number }]
  'export:attempt': [{ id: number; format: ExportFormat }, { saved: boolean; path?: string; rows?: number }]
  'export:answers': [{ filter: HistoryFilter; format: ExportFormat }, { saved: boolean; path?: string; rows?: number }]

  'updates:check': [void, UpdateInfo]
  'updates:open': [{ url: string }, void]
  'updates:download': [void, UpdateProgress]
  'updates:progress': [void, UpdateProgress]
  'updates:install': [void, void]
  'updates:getAutoCheck': [void, boolean]
  'updates:setAutoCheck': [{ enabled: boolean }, void]
  'ai:status': [void, AiStatus]
  'ai:saveKey': [{ key: string }, { label: string; freeTier: boolean; model: string | null }]
  'ai:forgetKey': [void, void]
  'ai:models': [void, AiModel[]]
  'ai:setModel': [{ model: string }, void]
  'ai:setMarking': [{ on: boolean }, void]
  'ai:testModel': [{ model: string }, { ok: true; seconds: number } | { ok: false; error: string }]
  'ai:pickSources': [void, SourceFile[]]
  'ai:addSource': [{ name: string; bytes: Uint8Array }, SourceFile]
  'ai:dropSource': [{ token: string }, void]
  'ai:generate': [GenerateRequest, GenerateResult]
  'ai:openKeysPage': [void, void]
  'materials:list': [{ moduleId: number }, MaterialRow[]]
  'materials:pick': [{ moduleId: number }, { added: MaterialRow[]; problems: string[] }]
  'materials:add': [{ moduleId: number; name: string; bytes: Uint8Array }, MaterialRow]
  'materials:rename': [{ id: number; label: string }, void]
  'materials:remove': [{ id: number }, void]
  'materials:removeMany': [{ ids: number[] }, number]
  'materials:show': [{ id: number }, void]
  'attempts:answerWritten': [{ attemptId: number; questionId: number; text: string }, void]
  'attempts:markWritten': [{ attemptId: number; questionId: number }, QuestionFeedback]
  'attempts:adjustMarks': [{ attemptId: number; questionId: number; awarded: number[] }, AttemptResult]
  'attempts:markPending': [{ id: number }, AttemptResult]
  'onboarding:get': [void, boolean]
  'onboarding:done': [void, void]
  'settings:getPrefs': [void, LocalPrefs]
  'settings:setPrefs': [Partial<LocalPrefs>, LocalPrefs]
  'viewer:material': [{ id: number }, ViewerMaterial]
  'viewer:pdf': [{ id: number }, Uint8Array]
  'notes:list': [{ materialId: number }, MaterialNote[]]
  'notes:counts': [{ moduleId: number }, Record<number, number>]
  'notes:add': [NewNote, MaterialNote]
  'notes:update': [{ id: number; colour?: NoteColour; note?: string | null }, MaterialNote]
  'notes:delete': [{ id: number }, void]
  'notes:explainStatus': [null, ExplainStatus]
  'notes:explain': [ExplainRequest, MaterialNote]
  'notes:explainPrompt': [ExplainRequest, string]
  'notes:cancelExplain': [null, void]
  'search:query': [{ text: string }, SearchHit[]]
  'mistakes:explain': [{ attemptId: number; questionId: number }, MistakeExplanation]
  'mistakes:prompt': [{ attemptId: number; questionId: number }, string]
  'mistakes:cancel': [null, void]
  'packs:list': [{ moduleId: number }, StudyPackRow[]]
  'packs:get': [{ id: number }, StudyPack]
  'packs:make': [PackScope, PackMade]
  'packs:prompt': [PackScope, string]
  'packs:fromReply': [PackScope & { reply: string }, PackMade]
  'packs:cancel': [null, void]
  'packs:delete': [{ id: number }, void]
  'packs:pdf': [{ id: number; kind: 'report' | 'slides' }, string | null]
  'settings:getTheme': [void, ThemePreference]
  'settings:setTheme': [{ theme: ThemePreference }, void]

  'data:info': [void, DataInfo]
  'data:showInFolder': [void, void]
  'data:move': [void, { moved: boolean; dataDir?: string }]
  'data:pickSwitch': [void, FolderInspection | null]
  'data:switch': [{ token: string }, { dataDir: string }]
  'data:export': [void, { saved: boolean; path?: string }]
  'data:pickRestore': [void, RestoreCheck | null]
  'data:restore': [{ token: string }, { restored: boolean; backup: string }]
  'data:backupNow': [void, { filename: string }]

  'help:saveSample': [{ which: 'template' | 'example' }, { saved: boolean; path?: string }]
  'help:copy': [{ text: string }, void]

  'claude:status': [void, ClaudeStatus]
  'claude:setPermissions': [Partial<McpPermissions>, ClaudeStatus]
  'claude:installDesktop': [void, ClaudeStatus]
  'claude:removeDesktop': [void, ClaudeStatus]
  'claude:openDesktop': [void, void]
  'claude:markWithCode': [{ attemptId: number }, ClaudeMarkResult]
  'claude:cancelMark': [void, void]
  'claude:allowMarking': [void, ClaudeStatus]
  'drafts:list': [{ moduleId: number | null }, QuizDraftRow[]]
  'drafts:preview': [{ id: number }, { draft: QuizDraftRow; preview: ImportPreview }]
  'drafts:approve': [{ id: number; title: string }, ImportResult]
  'drafts:discard': [{ id: number }, void]

  'sync:status': [void, SyncStatus]
  'sync:now': [void, SyncStatus]
  'sync:resolve': [{ choice: 'combine' | 'keep-local' | 'replace' }, SyncStatus]
  'sync:setupDrive': [void, SyncStatus]
  'sync:cancelSignIn': [void, void]
  'sync:signInAgain': [void, SyncStatus]
  'sync:pickFolder': [void, SyncStatus | null]
  'sync:stop': [void, SyncStatus]
  'sync:setOptions': [{ auto?: boolean; includeMaterials?: boolean; keepCopies?: boolean }, SyncStatus]
  'sync:copies': [void, SyncCopy[]]
  'sync:restoreCopy': [{ rev: string }, SyncStatus]
  'sync:open': [void, void]
  'sync:ackCombined': [void, void]
}

export type Channel = keyof IpcContract
export type Req<C extends Channel> = IpcContract[C][0]
export type Res<C extends Channel> = IpcContract[C][1]

export const CHANNELS = [
  'app:boot',
  'app:version',
  'app:openReleases',
  'app:setTitleBarTheme',
  'app:systemDark',
  'setup:inspectDefault',
  'setup:pickFolder',
  'setup:create',
  'setup:useExisting',
  'setup:retry',
  'setup:locate',
  'modules:list',
  'modules:create',
  'modules:update',
  'modules:archive',
  'modules:delete',
  'modules:detail',
  'modules:settings',
  'exams:upcoming',
  'exams:of',
  'exams:set',
  'presets:list',
  'presets:save',
  'presets:delete',
  'modules:study',
  'quizzes:detail',
  'quizzes:rename',
  'quizzes:settings',
  'quizzes:archive',
  'quizzes:delete',
  'quizzes:all',
  'import:pickFile',
  'import:openZip',
  'import:preview',
  'import:commit',
  'import:sample',
  'attempts:start',
  'attempts:session',
  'attempts:answer',
  'attempts:answerMatch',
  'attempts:reveal',
  'attempts:flag',
  'attempts:tick',
  'attempts:submit',
  'attempts:abandon',
  'attempts:result',
  'attempts:inProgress',
  'attempts:startSet',
  'cram:start',
  'cram:next',
  'cram:status',
  'stats:dashboard',
  'stats:study',
  'history:list',
  'history:export',
  'export:attempt',
  'export:answers',
  'updates:check',
  'updates:open',
  'updates:download',
  'updates:progress',
  'updates:install',
  'updates:getAutoCheck',
  'updates:setAutoCheck',
  'ai:status',
  'ai:saveKey',
  'ai:forgetKey',
  'ai:models',
  'ai:setModel',
  'ai:setMarking',
  'ai:testModel',
  'ai:pickSources',
  'ai:addSource',
  'ai:dropSource',
  'ai:generate',
  'ai:openKeysPage',
  'materials:list',
  'materials:pick',
  'materials:add',
  'materials:rename',
  'materials:remove',
  'materials:removeMany',
  'materials:show',
  'attempts:answerWritten',
  'attempts:markWritten',
  'attempts:adjustMarks',
  'attempts:markPending',
  'onboarding:get',
  'onboarding:done',
  'settings:getPrefs',
  'settings:setPrefs',
  'viewer:material',
  'viewer:pdf',
  'notes:list',
  'notes:counts',
  'notes:add',
  'notes:update',
  'notes:delete',
  'notes:explainStatus',
  'notes:explain',
  'notes:explainPrompt',
  'notes:cancelExplain',
  'search:query',
  'mistakes:explain',
  'mistakes:prompt',
  'mistakes:cancel',
  'packs:list',
  'packs:get',
  'packs:make',
  'packs:prompt',
  'packs:fromReply',
  'packs:cancel',
  'packs:delete',
  'packs:pdf',
  'settings:getTheme',
  'settings:setTheme',
  'data:info',
  'data:showInFolder',
  'data:move',
  'data:pickSwitch',
  'data:switch',
  'data:export',
  'data:pickRestore',
  'data:restore',
  'data:backupNow',
  'help:saveSample',
  'help:copy',
  'claude:status',
  'claude:setPermissions',
  'claude:installDesktop',
  'claude:removeDesktop',
  'claude:openDesktop',
  'claude:markWithCode',
  'claude:cancelMark',
  'claude:allowMarking',
  'drafts:list',
  'drafts:preview',
  'drafts:approve',
  'drafts:discard',
  'sync:status',
  'sync:now',
  'sync:resolve',
  'sync:setupDrive',
  'sync:cancelSignIn',
  'sync:signInAgain',
  'sync:pickFolder',
  'sync:stop',
  'sync:setOptions',
  'sync:copies',
  'sync:restoreCopy',
  'sync:open',
  'sync:ackCombined'
] as const satisfies readonly Channel[]

// Compile-time check that CHANNELS lists every channel in the contract.
type MissingChannels = Exclude<Channel, (typeof CHANNELS)[number]>
export const _allChannelsListed: MissingChannels extends never ? true : MissingChannels = true

export type IpcEnvelope<T> = { ok: true; data: T } | { ok: false; error: string }

export interface TallyBridge {
  platform: 'darwin' | 'win32' | 'linux' | string
  invoke<C extends Channel>(channel: C, ...args: Req<C> extends void ? [] : [Req<C>]): Promise<Res<C>>
  /** Called when the operating system switches between light and dark. Returns an unsubscribe function. */
  onSystemTheme(listener: (dark: boolean) => void): () => void
  /** Called whenever sync's status changes. Returns an unsubscribe function. */
  onSync(listener: (status: SyncStatus) => void): () => void
}

export const THEME_EVENT = 'tally:system-theme'
export const SYNC_EVENT = 'tally:sync'

/** The GitHub repository Tally checks for updates and links to. */
export const REPO_OWNER = 'aditya-66s'
export const REPO_NAME = 'tally-quizzer'
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`
export const RELEASES_URL = `${REPO_URL}/releases`
export const MAX_CSV_BYTES = 2 * 1024 * 1024
export const MAX_QUESTIONS = 500
