import { useEffect, useRef, useState } from 'react'
import { EditorView } from '@codemirror/view'
import { languages } from '@codemirror/language-data'
import { oneDark } from '@codemirror/theme-one-dark'
import CodeMirror from '@uiw/react-codemirror'
import {
  Download,
  FileCode2,
  FileUp,
  LoaderCircle,
  Play,
  Sparkles,
} from 'lucide-react'
import { explainCode } from './services/api'

const STORAGE_PREFIX = 'patchproof.web-playground.'
const MAX_FILE_CHARS = 20000
const MAX_FILE_LINES = 200
const MAX_PREVIEW_OUTPUT = 16000
const PREVIEW_TIMEOUT_MS = 5000

const WEB_FILES = {
  html: { label: 'HTML', fileName: 'index.html', language: 'HTML' },
  css: { label: 'CSS', fileName: 'styles.css', language: 'CSS' },
  javascript: {
    label: 'JavaScript',
    fileName: 'script.js',
    language: 'JavaScript',
  },
}

const EMPTY_FILES = {
  html: '<h1>Hello, web!</h1>\n<p>Edit the HTML, CSS, and JavaScript tabs.</p>',
  css: 'body {\n  font-family: sans-serif;\n  padding: 2rem;\n}\n\nh1 {\n  color: #0891b2;\n}',
  javascript: "console.log('JavaScript is connected!')",
}

const PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src data: blob:; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
const LANGUAGE_EXTENSIONS = [...languages]

function readFiles(storageKey) {
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (!saved) return { files: EMPTY_FILES, error: '' }

    const parsed = JSON.parse(saved)
    if (
      !parsed ||
      typeof parsed.html !== 'string' ||
      typeof parsed.css !== 'string' ||
      typeof parsed.javascript !== 'string'
    ) {
      throw new Error('Saved web project is invalid.')
    }
    return { files: parsed, error: '' }
  } catch (error) {
    return {
      files: EMPTY_FILES,
      error: `The saved web project could not be loaded: ${error.message}`,
    }
  }
}

function languageSupport(language) {
  return LANGUAGE_EXTENSIONS.find(
    (item) => item.name.toLowerCase() === language.toLowerCase(),
  )
}

function sanitizeMarkup(source) {
  const parsed = new DOMParser().parseFromString(source, 'text/html')
  parsed
    .querySelectorAll('script, iframe, object, embed, base, form, link, meta')
    .forEach((element) => element.remove())

  parsed.querySelectorAll('*').forEach((element) => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      const value = attribute.value.trim().toLowerCase()
      if (name.startsWith('on')) {
        element.removeAttribute(attribute.name)
      } else if (
        ['src', 'srcset', 'href', 'action', 'formaction'].includes(name) &&
        value &&
        !value.startsWith('data:') &&
        !value.startsWith('blob:') &&
        !value.startsWith('#')
      ) {
        element.removeAttribute(attribute.name)
      }
    }
  })

  return parsed.body.innerHTML
}

function createPreviewDocument(files, runId) {
  const markup = sanitizeMarkup(files.html)
  const css = JSON.stringify(files.css).replace(/</g, '\\u003c')
  const javascript = JSON.stringify(files.javascript).replace(/</g, '\\u003c')
  const bootstrap = `
    const runId = ${runId}
    const send = (type, payload = {}) =>
      parent.postMessage({ channel: 'patchproof:web-preview', runId, type, ...payload }, '*')
    const stringify = (value) => {
      if (typeof value === 'string') return value
      try { return JSON.stringify(value) ?? String(value) }
      catch { return String(value) }
    }
    for (const level of ['log', 'info', 'warn', 'error']) {
      const original = console[level].bind(console)
      console[level] = (...values) => {
        send('output', { level, text: values.map(stringify).join(' ') })
        original(...values)
      }
    }
    addEventListener('error', (event) => {
      send('error', { message: event.message || 'JavaScript execution failed.' })
    })
    addEventListener('unhandledrejection', (event) => {
      send('error', { message: stringify(event.reason) })
    })
    const style = document.createElement('style')
    style.textContent = ${css}
    document.head.append(style)
    ;(async () => {
      try {
        const source = ${javascript}
        await new Function('return (async () => {' + source + '\\n})()')()
        send('complete')
      } catch (error) {
        send('error', { message: error instanceof Error ? error.message : String(error) })
        send('complete')
      }
    })()
  `

  return `<!doctype html>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">
    <body>${markup || '<p>Your preview will appear here.</p>'}
      <script>${bootstrap}</script>
    </body>`
}

export default function WebPlayground({ userId }) {
  const storageKey = `${STORAGE_PREFIX}${userId}`
  const [initialState] = useState(() => readFiles(storageKey))
  const [files, setFiles] = useState(initialState.files)
  const [activeTab, setActiveTab] = useState('html')
  const [loadedLanguage, setLoadedLanguage] = useState(null)
  const [previewDocument, setPreviewDocument] = useState('')
  const [previewResult, setPreviewResult] = useState(null)
  const [frameKey, setFrameKey] = useState(0)
  const [explanation, setExplanation] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(initialState.error)
  const [notice, setNotice] = useState('')
  const frameRef = useRef(null)
  const fileInput = useRef(null)
  const filesRef = useRef(files)
  const runId = useRef(0)
  const timeout = useRef(null)
  const currentFile = WEB_FILES[activeTab]
  const code = files[activeTab]
  const sourceLines = code.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')

  useEffect(() => {
    let active = true
    const description = languageSupport(currentFile.language)
    description
      ?.load()
      .then((support) => {
        if (active) setLoadedLanguage({ name: currentFile.language, support })
      })
      .catch(() => {
        if (active) {
          setLoadedLanguage({ name: currentFile.language, support: null })
          setError(`Syntax highlighting could not be loaded for ${currentFile.language}.`)
        }
      })
    return () => {
      active = false
    }
  }, [currentFile.language])

  function saveFiles(nextFiles) {
    filesRef.current = nextFiles
    setFiles(nextFiles)
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(nextFiles))
    } catch (storageError) {
      setError(`Your web project could not be saved: ${storageError.message}`)
    }
  }

  useEffect(
    () => () => {
      if (timeout.current) window.clearTimeout(timeout.current)
    },
    [],
  )

  function handleCodeChange(value) {
    if (timeout.current) window.clearTimeout(timeout.current)
    timeout.current = null
    runId.current += 1
    saveFiles({ ...filesRef.current, [activeTab]: value })
    setExplanation(null)
    setPreviewResult(null)
    setPreviewDocument('')
    setError('')
    setNotice('')
  }

  function handleTabChange(tab) {
    setActiveTab(tab)
    setExplanation(null)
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

    const extensionName = file.name.split('.').pop()?.toLowerCase()
    const tab = {
      html: 'html',
      htm: 'html',
      css: 'css',
      js: 'javascript',
      mjs: 'javascript',
    }[extensionName]
    if (!tab) {
      setError('Open an HTML, CSS, or JavaScript file in the web playground.')
      return
    }

    try {
      const contents = await file.text()
      if (contents.includes('\0')) {
        setError('This file does not appear to be a text source file.')
        return
      }
      if (timeout.current) window.clearTimeout(timeout.current)
      timeout.current = null
      runId.current += 1
      saveFiles({ ...filesRef.current, [tab]: contents })
      setActiveTab(tab)
      setExplanation(null)
      setPreviewResult(null)
      setPreviewDocument('')
      setError('')
      setNotice(`Loaded ${file.name} into the ${WEB_FILES[tab].label} tab.`)
    } catch (fileError) {
      setError(`The selected file could not be opened: ${fileError.message}`)
    }
  }

  function handleDownload() {
    const file = WEB_FILES[activeTab]
    const objectUrl = URL.createObjectURL(
      new Blob([code], { type: 'text/plain;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = file.fileName
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  async function handleExplain() {
    if (!code.trim()) {
      setError('Enter code in this tab before requesting an explanation.')
      return
    }
    if (code.length > MAX_FILE_CHARS || sourceLines.length > MAX_FILE_LINES) {
      setError(
        `Keep each file to ${MAX_FILE_CHARS.toLocaleString()} characters and ${MAX_FILE_LINES} lines or fewer.`,
      )
      return
    }

    setBusy('explain')
    setError('')
    setNotice('')
    setExplanation(null)
    try {
      setExplanation(await explainCode(code, currentFile.language))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  function handleRun() {
    const totalCharacters = Object.values(files).reduce(
      (total, source) => total + source.length,
      0,
    )
    if (totalCharacters > MAX_FILE_CHARS * 3) {
      setError('Keep the combined web project to 60,000 characters or fewer.')
      return
    }

    if (timeout.current) window.clearTimeout(timeout.current)
    const currentRun = ++runId.current
    setError('')
    setNotice('')
    setExplanation(null)
    setPreviewResult({
      id: currentRun,
      status: 'running',
      stdout: '',
      stderr: '',
    })
    setPreviewDocument(createPreviewDocument(files, currentRun))
    setFrameKey((key) => key + 1)
    timeout.current = window.setTimeout(() => {
      if (runId.current !== currentRun) return
      runId.current += 1
      timeout.current = null
      setPreviewResult({
        id: currentRun,
        status: 'timed-out',
        stdout: '',
        stderr: `Preview execution exceeded ${PREVIEW_TIMEOUT_MS / 1000} seconds.`,
      })
      setPreviewDocument('')
      setFrameKey((key) => key + 1)
    }, PREVIEW_TIMEOUT_MS)
  }

  useEffect(() => {
    function handlePreviewMessage(event) {
      if (
        event.source !== frameRef.current?.contentWindow ||
        event.data?.channel !== 'patchproof:web-preview' ||
        event.data.runId !== runId.current
      ) {
        return
      }

      const message = event.data
      if (message.type === 'complete' && timeout.current) {
        window.clearTimeout(timeout.current)
        timeout.current = null
      }
      setPreviewResult((current) => {
        if (!current || current.id !== message.runId) return current
        if (message.type === 'output') {
          const output = `${current.stdout}${message.level === 'error' ? '' : `${message.text}\n`}`
          const errors =
            message.level === 'error'
              ? `${current.stderr}${message.text}\n`
              : current.stderr
          return {
            ...current,
            stdout: output.slice(0, MAX_PREVIEW_OUTPUT),
            stderr: errors.slice(0, MAX_PREVIEW_OUTPUT),
          }
        }
        if (message.type === 'error') {
          return {
            ...current,
            status: 'failed',
            stderr: `${current.stderr}${message.message}\n`.slice(
              0,
              MAX_PREVIEW_OUTPUT,
            ),
          }
        }
        if (message.type === 'complete') {
          return {
            ...current,
            status: current.status === 'failed' ? 'failed' : 'completed',
          }
        }
        return current
      })
    }

    window.addEventListener('message', handlePreviewMessage)
    return () => window.removeEventListener('message', handlePreviewMessage)
  }, [])

  return (
    <main className="mx-auto grid max-w-[1500px] gap-5 px-4 py-5 sm:px-5 sm:py-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:px-8">
      <section className="min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-[#0d0f14]">
        <header className="flex flex-col gap-4 border-b border-zinc-800 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileCode2 size={17} className="shrink-0 text-cyan-300" />
              <h1 className="font-semibold text-white">Web playground</h1>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Edit connected HTML, CSS, and JavaScript files.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".html,.htm,.css,.js,.mjs,text/html,text/css,text/javascript"
              className="sr-only"
              onChange={handleOpenFile}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              <FileUp size={15} />
              Open file
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              <Download size={15} />
              Download {currentFile.label}
            </button>
          </div>
        </header>

        <div
          role="tablist"
          aria-label="Web project files"
          className="flex border-b border-zinc-800 bg-zinc-950/50"
        >
          {Object.entries(WEB_FILES).map(([tab, file]) => (
            <button
              key={tab}
              id={`web-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls="web-code-panel"
              onClick={() => handleTabChange(tab)}
              className={`border-b-2 px-4 py-3 text-xs transition ${
                activeTab === tab
                  ? 'border-cyan-300 text-cyan-200'
                  : 'border-transparent text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {file.fileName}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3 sm:px-5">
          <div className="min-w-0 text-xs text-zinc-500">
            <span className="font-mono text-zinc-300">{currentFile.fileName}</span>
            <span className="mx-2 text-zinc-700">·</span>
            {sourceLines.length} lines
          </div>
          <button
            type="button"
            onClick={handleExplain}
            disabled={Boolean(busy) || !code.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
          >
            {busy === 'explain' ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            Explain this file
          </button>
        </div>

        <div
          id="web-code-panel"
          role="tabpanel"
          aria-labelledby={`web-tab-${activeTab}`}
          className="min-w-0 overflow-hidden"
        >
          <CodeMirror
            aria-label={`${currentFile.label} source editor`}
            value={code}
            onChange={handleCodeChange}
            height="min(58vh, 640px)"
            theme={oneDark}
            extensions={[
              ...(loadedLanguage?.name === currentFile.language &&
              loadedLanguage.support
                ? [loadedLanguage.support]
                : []),
              EditorView.lineWrapping,
              EditorView.contentAttributes.of({
                'aria-label': `${currentFile.label} source editor`,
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

        {(error || notice) && (
          <p
            role={error ? 'alert' : 'status'}
            className={`border-t px-4 py-3 text-sm ${
              error ? 'border-red-900/60 text-red-300' : 'text-emerald-300'
            }`}
          >
            {error || notice}
          </p>
        )}

        {explanation && (
          <section className="max-h-72 space-y-3 overflow-y-auto border-t border-zinc-800 p-4">
            <p className="text-sm leading-6 text-zinc-300">
              {explanation.summary}
            </p>
            {explanation.lines.map((line) => (
              <article
                key={line.line_number}
                className="grid grid-cols-[32px_minmax(0,1fr)] gap-2"
              >
                <span className="text-right font-mono text-xs text-cyan-300">
                  {line.line_number}
                </span>
                <p className="text-xs leading-5 text-zinc-400">
                  {line.explanation}
                </p>
              </article>
            ))}
          </section>
        )}

        <footer className="flex flex-col gap-3 border-t border-zinc-800 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-[11px] leading-5 text-zinc-600">
            Preview runs in a sandboxed frame with external network requests
            blocked.
          </p>
          <button
            type="button"
            onClick={handleRun}
            disabled={Boolean(busy) || previewResult?.status === 'running'}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 sm:w-auto"
          >
            {previewResult?.status === 'running' ? (
              <LoaderCircle size={16} className="animate-spin" />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
            {previewResult?.status === 'running'
              ? 'Running preview...'
              : 'Run web project'}
          </button>
        </footer>
      </section>

      <aside className="min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-[#0d0f14]">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-4">
          <h2 className="text-sm font-medium text-zinc-200">Live preview</h2>
          {previewResult && (
            <span className="rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-300">
              {previewResult.status}
            </span>
          )}
        </div>
        {previewDocument ? (
          <iframe
            key={frameKey}
            ref={frameRef}
            title="Connected HTML CSS and JavaScript preview"
            srcDoc={previewDocument}
            sandbox="allow-scripts"
            className="h-[min(58vh,640px)] w-full bg-white"
          />
        ) : (
          <div className="flex h-64 items-center justify-center px-6 text-center text-sm text-zinc-600">
            Run the project to preview its connected HTML, CSS, and JavaScript.
          </div>
        )}
        {previewResult && (
          <div className="space-y-3 border-t border-zinc-800 p-4">
            {previewResult.stdout ? (
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-black/30 p-3 font-mono text-xs text-zinc-300">
                {previewResult.stdout}
              </pre>
            ) : (
              <p className="text-xs text-zinc-600">
                JavaScript console output will appear here.
              </p>
            )}
            {previewResult.stderr && (
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-red-900/40 bg-red-950/20 p-3 font-mono text-xs text-red-300">
                {previewResult.stderr}
              </pre>
            )}
          </div>
        )}
      </aside>
    </main>
  )
}
