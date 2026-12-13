import { useEffect, useRef, useState } from 'react'
import { EditorView } from '@codemirror/view'
import { languages } from '@codemirror/language-data'
import { oneDark } from '@codemirror/theme-one-dark'
import CodeMirror from '@uiw/react-codemirror'
import WebPlayground from './WebPlayground'
import {
  Download,
  FileCode2,
  FileUp,
  Info,
  LoaderCircle,
  Play,
  Sparkles,
  SquareTerminal,
} from 'lucide-react'
import { explainCode, runPythonCode } from './services/api'

const EDITOR_STORAGE_PREFIX = 'patchproof.code-editor.'
const MAX_SOURCE_CHARS = 20000
const MAX_SOURCE_LINES = 200
const JAVASCRIPT_TIMEOUT_MS = 5000
const WEB_PLAYGROUND_LANGUAGE = 'Web Playground'
const languageNames = [...new Set(languages.map(({ name }) => name))].sort(
  (left, right) => left.localeCompare(right),
)
const HTML_PREVIEW_CSP =
  "default-src 'none'; script-src 'none'; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
const JAVASCRIPT_WORKER_SOURCE = `self.addEventListener('message', async (event) => {
  let output = ''
  const maxOutputLength = 16000
  const write = (...values) => {
    const remaining = maxOutputLength - output.length
    if (remaining <= 0) return
    output += values.map((value) => String(value)).join(' ').slice(0, remaining) + '\\n'
  }
  const safeConsole = {
    log: (...values) => write(...values),
    info: (...values) => write(...values),
    warn: (...values) => write(...values),
    error: (...values) => write(...values),
  }
  try {
    const run = new Function(
      'console',
      '"use strict"; return (async () => { ' + event.data.code + '\\n })()',
    )
    await run(safeConsole)
    self.postMessage({ status: 'completed', output, error: '' })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    self.postMessage({ status: 'failed', output, error: message })
  }
})`
const JAVASCRIPT_RUNNER_DOCUMENT = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; worker-src blob:">
<script>
  const workerSource = ${JSON.stringify(JAVASCRIPT_WORKER_SOURCE)}
  let worker = null
  let workerTimeout = null
  addEventListener('message', async (event) => {
    if (event.source !== parent || event.data?.type !== 'patchproof:run') return
    if (worker) worker.terminate()
    if (workerTimeout) clearTimeout(workerTimeout)
    const workerUrl = URL.createObjectURL(
      new Blob([workerSource], { type: 'text/javascript' }),
    )
    try {
      worker = new Worker(workerUrl)
    } catch (error) {
      URL.revokeObjectURL(workerUrl)
      parent.postMessage({
        type: 'patchproof:result',
        id: event.data.id,
        status: 'failed',
        output: '',
        error: error instanceof Error ? error.message : String(error),
      }, '*')
      return
    }
    let completed = false
    const finish = (result) => {
      if (completed) return
      completed = true
      clearTimeout(workerTimeout)
      worker.terminate()
      URL.revokeObjectURL(workerUrl)
      parent.postMessage({
        ...result,
        type: 'patchproof:result',
        id: event.data.id,
      }, '*')
    }
    worker.addEventListener('message', (message) => finish(message.data), { once: true })
    worker.addEventListener('error', (error) => {
      finish({ status: 'failed', output: '', error: error.message })
    }, { once: true })
    workerTimeout = setTimeout(() => {
      finish({
        status: 'timed-out',
        output: '',
        error: 'Execution exceeded 5 seconds.',
      })
    }, ${JAVASCRIPT_TIMEOUT_MS})
    worker.postMessage({ code: event.data.code })
  })
</script>`

function emptyDraft() {
  return {
    code: '',
    language: 'Python',
    customLanguage: '',
    fileName: 'Untitled',
    explanation: null,
  }
}

function readDraft(storageKey) {
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (!saved) return { draft: emptyDraft(), error: '' }

    const parsed = JSON.parse(saved)
    if (
      typeof parsed.code !== 'string' ||
      typeof parsed.language !== 'string' ||
      typeof parsed.customLanguage !== 'string' ||
      typeof parsed.fileName !== 'string' ||
      (parsed.explanation !== null &&
        (typeof parsed.explanation?.summary !== 'string' ||
          !Array.isArray(parsed.explanation?.lines) ||
          parsed.explanation.lines.some(
            (line) =>
              !Number.isInteger(line?.line_number) ||
              typeof line?.explanation !== 'string',
          )))
    ) {
      throw new Error('Saved editor draft is invalid.')
    }
    return {
      draft: {
        ...emptyDraft(),
        ...parsed,
      },
      error: '',
    }
  } catch (draftError) {
    return {
      draft: emptyDraft(),
      error: `The saved editor draft could not be loaded: ${draftError.message}`,
    }
  }
}

function findLanguageByName(name) {
  const normalizedName = name.toLowerCase()
  return languages.find(
    (language) =>
      language.name.toLowerCase() === normalizedName ||
      language.alias.some((alias) => alias.toLowerCase() === normalizedName),
  )
}

function findLanguageForFile(fileName) {
  const extension = fileName.split('.').pop()?.toLowerCase()
  return languages.find((language) =>
    language.extensions.some((candidate) => candidate.toLowerCase() === extension),
  )
}

function createMarkupPreview(code, language) {
  const content =
    language === 'CSS'
      ? `<style>${code}</style><main class="preview">CSS preview</main>`
      : code
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${HTML_PREVIEW_CSP}">${content}`
}

export default function CodeEditor({ userId }) {
  const storageKey = `${EDITOR_STORAGE_PREFIX}${userId}`
  const [initialState] = useState(() => readDraft(storageKey))
  const [code, setCode] = useState(initialState.draft.code)
  const [language, setLanguage] = useState(initialState.draft.language)
  const [customLanguage, setCustomLanguage] = useState(
    initialState.draft.customLanguage,
  )
  const [fileName, setFileName] = useState(initialState.draft.fileName)
  const [explanation, setExplanation] = useState(
    initialState.draft.explanation,
  )
  const [loadedLanguage, setLoadedLanguage] = useState(null)
  const [busy, setBusy] = useState('')
  const [runResult, setRunResult] = useState(null)
  const [previewDocument, setPreviewDocument] = useState('')
  const [javascriptFrameKey, setJavascriptFrameKey] = useState(0)
  const [javascriptReady, setJavascriptReady] = useState(false)
  const [error, setError] = useState(initialState.error)
  const [notice, setNotice] = useState('')
  const fileInput = useRef(null)
  const javascriptFrame = useRef(null)
  const activeRunId = useRef(0)
  const executionInProgress = useRef(false)
  const runTimeout = useRef(null)
  const activeLanguage =
    language === 'other' ? customLanguage.trim() : language
  const languageExtension =
    loadedLanguage?.name === language ? loadedLanguage.support : null
  const sourceLines = code.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const canRun =
    language === 'Python' ||
    language === 'JavaScript' ||
    language === 'HTML' ||
    language === 'CSS'

  useEffect(() => {
    function handleExecutionMessage(event) {
      if (event.source !== javascriptFrame.current?.contentWindow) return
      const result = event.data
      if (
        result?.type !== 'patchproof:result' ||
        result.id !== activeRunId.current
      ) {
        return
      }
      if (runTimeout.current) window.clearTimeout(runTimeout.current)
      runTimeout.current = null
      setRunResult({
        mode: 'javascript',
        status: result.status,
        stdout: result.output || '',
        stderr: result.error || '',
      })
      executionInProgress.current = false
      setBusy('')
      setJavascriptReady(false)
      setJavascriptFrameKey((key) => key + 1)
    }

    window.addEventListener('message', handleExecutionMessage)
    return () => {
      window.removeEventListener('message', handleExecutionMessage)
      if (runTimeout.current) window.clearTimeout(runTimeout.current)
    }
  }, [])

  useEffect(() => {
    let active = true
    const description = findLanguageByName(language)
    if (!description) {
      return () => {
        active = false
      }
    }

    description
      .load()
      .then((support) => {
        if (active) setLoadedLanguage({ name: language, support })
      })
      .catch(() => {
        if (active) {
          setLoadedLanguage({ name: language, support: null })
          setError(`Syntax highlighting could not be loaded for ${language}.`)
        }
      })

    return () => {
      active = false
    }
  }, [language])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          code,
          language,
          customLanguage,
          fileName,
          explanation,
        }),
      )
    } catch (storageError) {
      setError(`Your editor draft could not be saved: ${storageError.message}`)
    }
  }, [code, customLanguage, explanation, fileName, language, storageKey])

  function handleCodeChange(value) {
    cancelActiveRun()
    setCode(value)
    setExplanation(null)
    setRunResult(null)
    setPreviewDocument('')
    setError('')
    setNotice('')
  }

  function cancelActiveRun() {
    if (!executionInProgress.current) return
    activeRunId.current += 1
    executionInProgress.current = false
    if (runTimeout.current) window.clearTimeout(runTimeout.current)
    runTimeout.current = null
    if (busy) setBusy('')
    setJavascriptReady(false)
    setJavascriptFrameKey((key) => key + 1)
  }

  function handleLanguageChange(event) {
    cancelActiveRun()
    setLanguage(event.target.value)
    setExplanation(null)
    setRunResult(null)
    setPreviewDocument('')
    setError('')
    setNotice('')
  }

  async function handleOpenFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1_000_000) {
      setError('Choose a text file smaller than 1 MB.')
      return
    }

    try {
      const contents = await file.text()
      if (contents.includes('\0')) {
        setError('This file does not appear to be a text source file.')
        return
      }
      cancelActiveRun()
      const detectedLanguage = findLanguageForFile(file.name)
      setCode(contents)
      setFileName(file.name)
      setLanguage(detectedLanguage?.name ?? 'other')
      setCustomLanguage(
        detectedLanguage?.name ??
          file.name.split('.').pop()?.toUpperCase() ??
          '',
      )
      setExplanation(null)
      setRunResult(null)
      setPreviewDocument('')
      setError('')
      setNotice(`Loaded ${file.name}. Changes are saved in this browser.`)
    } catch (fileError) {
      setError(`The selected file could not be opened: ${fileError.message}`)
    }
  }

  async function handleExplain() {
    if (!code.trim()) {
      setError('Enter or open code before requesting an explanation.')
      return
    }
    if (code.length > MAX_SOURCE_CHARS) {
      setError(`Code must be ${MAX_SOURCE_CHARS.toLocaleString()} characters or fewer.`)
      return
    }
    if (sourceLines.length > MAX_SOURCE_LINES) {
      setError(`Code must contain ${MAX_SOURCE_LINES} lines or fewer.`)
      return
    }
    if (!activeLanguage) {
      setError('Enter the language name for this code.')
      return
    }

    setBusy('explain')
    setError('')
    setNotice('')
    setExplanation(null)
    try {
      const result = await explainCode(code, activeLanguage)
      setExplanation(result)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleRun() {
    if (!code.trim()) {
      setError('Enter or open code before running it.')
      return
    }
    if (code.length > MAX_SOURCE_CHARS) {
      setError(`Code must be ${MAX_SOURCE_CHARS.toLocaleString()} characters or fewer.`)
      return
    }
    if (sourceLines.length > MAX_SOURCE_LINES) {
      setError(`Code must contain ${MAX_SOURCE_LINES} lines or fewer.`)
      return
    }
    if (!canRun) {
      setError('Execution is available for Python, JavaScript, HTML, and CSS only.')
      return
    }

    setError('')
    setNotice('')
    setRunResult(null)
    setPreviewDocument('')
    const runId = ++activeRunId.current

    if (language === 'HTML' || language === 'CSS') {
      setPreviewDocument(createMarkupPreview(code, language))
      setRunResult({
        mode: 'markup',
        status: 'completed',
        stdout: '',
        stderr: '',
      })
      return
    }

    if (language === 'JavaScript') {
      if (!javascriptReady || !javascriptFrame.current?.contentWindow) {
        setError('The JavaScript sandbox is still starting. Try again shortly.')
        return
      }
      executionInProgress.current = true
      setBusy('run')
      setRunResult({
        mode: 'javascript',
        status: 'running',
        stdout: '',
        stderr: '',
      })
      runTimeout.current = window.setTimeout(() => {
        if (runId !== activeRunId.current) return
        activeRunId.current += 1
        runTimeout.current = null
        setRunResult({
          mode: 'javascript',
          status: 'timed-out',
          stdout: '',
          stderr: `Execution exceeded ${JAVASCRIPT_TIMEOUT_MS / 1000} seconds.`,
        })
        executionInProgress.current = false
        setBusy('')
        setJavascriptReady(false)
        setJavascriptFrameKey((key) => key + 1)
      }, JAVASCRIPT_TIMEOUT_MS)
      javascriptFrame.current.contentWindow.postMessage(
        { type: 'patchproof:run', id: runId, code },
        '*',
      )
      return
    }

    executionInProgress.current = true
    setBusy('run')
    try {
      const result = await runPythonCode(code)
      if (runId === activeRunId.current) {
        setRunResult({ ...result, mode: 'python' })
      }
    } catch (requestError) {
      if (runId === activeRunId.current) setError(requestError.message)
    } finally {
      if (runId === activeRunId.current) {
        executionInProgress.current = false
        setBusy('')
      }
    }
  }

  function handleDownload() {
    if (!code) {
      setError('There is no code to download.')
      return
    }

    const extensionLanguage = language === 'other' ? customLanguage : language
    const extension =
      findLanguageByName(extensionLanguage)?.extensions[0] ||
      extensionLanguage.toLowerCase().replace(/[^a-z0-9]+/g, '') ||
      'txt'
    const originalName = fileName.split(/[\\/]/).pop() || 'untitled'
    const extensionSeparator = originalName.lastIndexOf('.')
    const baseName =
      originalName === 'Untitled'
        ? 'untitled'
        : extensionSeparator > 0
          ? originalName.slice(0, extensionSeparator)
          : originalName
    const downloadName = `${baseName}.${extension}`
    const objectUrl = URL.createObjectURL(
      new Blob([code], { type: 'text/plain;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = downloadName
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  if (language === WEB_PLAYGROUND_LANGUAGE) {
    return <WebPlayground userId={userId} />
  }

  return (
    <main className="mx-auto grid max-w-[1500px] gap-5 px-4 py-5 sm:px-5 sm:py-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] lg:px-8">
      <section className="min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-[#0d0f14]">
        <div className="flex flex-col gap-4 border-b border-zinc-800 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileCode2 size={17} className="shrink-0 text-cyan-300" />
              <h1 className="font-semibold text-white">Code editor</h1>
            </div>
            <p className="mt-1 truncate text-xs text-zinc-500">
              Edit, open, and explain source code in many languages.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="text/*,.py,.js,.jsx,.ts,.tsx,.cs,.go,.java,.rs,.php,.json,.md,.sql,.yaml,.yml,.c,.cpp,.h,.hpp,.sh,.ps1,.rb,.swift,.kt"
              className="sr-only"
              onChange={handleOpenFile}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 transition hover:border-zinc-500 hover:text-white"
            >
              <FileUp size={15} />
              Open file
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={!code}
              className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={15} />
              Download
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-b border-zinc-800 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0 text-xs text-zinc-500">
            <span className="block truncate font-mono text-zinc-300">{fileName}</span>
            <span>{sourceLines.length} lines</span>
            <span className="mx-1.5 text-zinc-700">·</span>
            <span>{code.length.toLocaleString()} / {MAX_SOURCE_CHARS.toLocaleString()} characters</span>
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            Language
            <select
              aria-label="Editor language"
              value={language}
              onChange={handleLanguageChange}
              className="min-w-0 max-w-[220px] rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200 outline-none focus:border-cyan-400/50"
            >
              <option value="other">Plain text / Other</option>
              <option value={WEB_PLAYGROUND_LANGUAGE}>
                Web Playground (HTML/CSS/JS)
              </option>
              {languageNames.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>

        {language === 'other' && (
          <div className="border-b border-zinc-800 px-4 py-3 sm:px-5">
            <label className="block text-xs text-zinc-400">
              Language name for explanation
              <input
                type="text"
                maxLength={60}
                value={customLanguage}
                onChange={(event) => {
                  setCustomLanguage(event.target.value)
                  setExplanation(null)
                }}
                placeholder="For example, Kotlin or a domain-specific language"
                className="mt-2 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-cyan-400/50"
              />
            </label>
            <p className="mt-2 text-[11px] leading-5 text-zinc-600">
              Unsupported languages use plain-text editing; explanations depend on the language model’s knowledge.
            </p>
          </div>
        )}

        <div className="min-w-0 overflow-hidden">
          <CodeMirror
            aria-label="Code editor"
            value={code}
            onChange={handleCodeChange}
            placeholder="Type or paste code here, or open a local source file..."
            height="min(58vh, 640px)"
            theme={oneDark}
            extensions={[
              ...(languageExtension ? [languageExtension] : []),
              EditorView.lineWrapping,
              EditorView.contentAttributes.of({
                'aria-label': 'Source code editor',
              }),
            ]}
            basicSetup={{
              lineNumbers: true,
              foldGutter: true,
              highlightActiveLine: true,
              closeBrackets: true,
            }}
            className="text-sm"
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-zinc-800 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="flex items-start gap-2 text-[11px] leading-5 text-zinc-600">
            <Info size={14} className="mt-0.5 shrink-0" />
            Python runs in BoxLite with outbound networking disabled. JavaScript
            uses a sandboxed frame; HTML and CSS previews disable scripts.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleRun}
              disabled={
                Boolean(busy) ||
                !code.trim() ||
                !canRun ||
                (language === 'JavaScript' && !javascriptReady)
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-cyan-400/40 px-4 py-2.5 text-sm font-medium text-cyan-200 transition hover:bg-cyan-400/10 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:text-zinc-600 sm:w-auto"
            >
              {busy === 'run' ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <SquareTerminal size={15} />
              )}
              {busy === 'run' ? 'Running...' : 'Run code'}
            </button>
            <button
              type="button"
              onClick={handleExplain}
              disabled={Boolean(busy) || !code.trim() || !activeLanguage}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-600 sm:w-auto"
            >
              {busy === 'explain' ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Play size={15} fill="currentColor" />
              )}
              {busy === 'explain'
                ? 'Explaining lines...'
                : 'Explain code line by line'}
            </button>
          </div>
        </div>
        <p className="border-t border-zinc-800 px-4 py-2.5 text-[11px] text-zinc-600 sm:px-5">
          Run support: Python, JavaScript, HTML, and CSS. Other languages can
          still be edited and explained.
        </p>
        {(error || notice) && (
          <div
            className={`border-t px-4 py-3 text-sm sm:px-5 ${
              error
                ? 'border-red-900/60 bg-red-950/20 text-red-300'
                : 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300'
            }`}
            role={error ? 'alert' : 'status'}
          >
            {error || notice}
          </div>
        )}
        {runResult && (
          <section
            className="border-t border-zinc-800 p-4 sm:p-5"
            aria-label="Execution result"
            aria-live="polite"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-zinc-200">
                {runResult.mode === 'markup' ? 'Sandboxed preview' : 'Run output'}
              </h2>
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] ${
                  runResult.status === 'completed'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : runResult.status === 'running'
                      ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
                      : 'border-red-500/30 bg-red-500/10 text-red-300'
                }`}
              >
                {runResult.status}
              </span>
            </div>
            {runResult.mode === 'python' && (
              <p className="mb-3 text-xs text-zinc-500">
                Exit code: {runResult.exit_code ?? '—'}
                <span className="mx-2 text-zinc-700">·</span>
                {runResult.duration_ms} ms
              </p>
            )}
            {runResult.mode === 'markup' && (
              <iframe
                title={`${language} sandboxed preview`}
                srcDoc={previewDocument}
                sandbox=""
                className="h-72 w-full rounded-md border border-zinc-700 bg-white"
              />
            )}
            {runResult.mode === 'javascript' && runResult.status === 'running' && (
              <p className="text-xs text-zinc-500">
                JavaScript is running in a restricted frame (5-second limit).
              </p>
            )}
            {runResult.stdout && (
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-zinc-800 bg-black/30 p-3 font-mono text-xs leading-5 text-zinc-300">
                {runResult.stdout}
              </pre>
            )}
            {runResult.stderr && (
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-red-900/40 bg-red-950/20 p-3 font-mono text-xs leading-5 text-red-300">
                {runResult.stderr}
              </pre>
            )}
          </section>
        )}
        <iframe
          key={javascriptFrameKey}
          ref={javascriptFrame}
          title="Restricted JavaScript execution frame"
          srcDoc={JAVASCRIPT_RUNNER_DOCUMENT}
          sandbox="allow-scripts"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onLoad={() => setJavascriptReady(true)}
        />
      </section>

      <aside className="min-w-0 rounded-xl border border-zinc-800 bg-[#0d0f14]">
        <div className="border-b border-zinc-800 px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <Sparkles size={17} className="text-cyan-300" />
            <h2 className="text-sm font-medium text-zinc-200">Line-by-line explanation</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Beginner-friendly notes for {activeLanguage || 'your selected language'}.
          </p>
        </div>
        {!explanation ? (
          <div className="flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center">
            <FileCode2 size={24} className="mb-3 text-zinc-700" />
            <p className="text-sm text-zinc-500">Your explanation will appear here.</p>
            <p className="mt-2 max-w-xs text-xs leading-5 text-zinc-700">
              Enter or open a source file, choose its language, then explain it line by line.
            </p>
          </div>
        ) : (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4 sm:p-5">
            <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/[0.05] p-3.5">
              <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-cyan-300">
                Overview
              </div>
              <p className="text-sm leading-6 text-zinc-300">{explanation.summary}</p>
            </div>
            <div className="space-y-2">
              {explanation.lines.map((line) => (
                <article
                  key={line.line_number}
                  className="grid min-w-0 grid-cols-[36px_minmax(0,1fr)] gap-2 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3"
                >
                  <span className="pt-0.5 text-right font-mono text-[11px] text-cyan-300">
                    {line.line_number}
                  </span>
                  <div className="min-w-0">
                    <pre className="mb-2 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-zinc-500">
                      {sourceLines[line.line_number - 1] || '(blank line)'}
                    </pre>
                    <p className="break-words text-xs leading-5 text-zinc-300">
                      {line.explanation}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </aside>
    </main>
  )
}
