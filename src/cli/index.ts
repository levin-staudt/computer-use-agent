import { plannerModels } from '../core/models'
import { parseArgs } from 'node:util'
import { Glide } from './runtime'
import { explainFailure, localize } from '../i18n'

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      model: { type: 'string', default: 'auto' },
      reasoning: { type: 'string', default: 'low' },
      language: { type: 'string', default: 'de' },
      vision: { type: 'boolean' },
    },
  })
  const task = positionals.join(' ').trim()
  if (values.help || !task) {
    console.log(
      `glide [--json] [--vision] [--language de|en] [--model auto|${plannerModels.join('|')}] [--reasoning off|low|high|max] "Task"\nRequires a visible desktop. Set DEEPSEEK_API_KEY for DeepSeek or AI_GATEWAY_API_KEY for Gateway models. Ctrl+C or Escape in this terminal stops the run.`,
    )
    return values.help ? 0 : 2
  }
  const controller = new AbortController()
  const stop = () => controller.abort()
  const onKey = (buf: Buffer) => {
    if (buf.includes(3) || buf.includes(27)) stop()
  }
  const tty = process.stdin.isTTY
  const wasRaw = process.stdin.isRaw
  const lang = values.language === 'en' ? 'en' : 'de'
  const output = (event: object, text: string) => console.log(values.json ? JSON.stringify(event) : text)
  process.on('SIGINT', stop).on('SIGTERM', stop)
  const timer = setTimeout(stop, 300000)
  try {
    if (tty) process.stdin.setRawMode(true).on('data', onKey)
    const result = await new Glide().run(
      {
        task,
        language: values.language,
        vision: !!values.vision,
        model: values.model,
        reasoning: values.reasoning,
        followUp: false,
      },
      controller.signal,
      {
        key: async (gateway) =>
          (gateway ? process.env.AI_GATEWAY_API_KEY : process.env.DEEPSEEK_API_KEY)?.trim() ?? '',
        progress: ({ entry, engine, reasoning }) =>
          output({ type: 'progress', ...entry, engine, reasoning }, localize(entry.text, lang)),
      },
    )
    output(
      { type: 'result', ...result },
      result.status === 'done' ? result.message : explainFailure(result.message, lang),
    )
    return result.status === 'done' ? 0 : result.status === 'stopped' ? 130 : 1
  } finally {
    clearTimeout(timer)
    process.off('SIGINT', stop).off('SIGTERM', stop)
    if (tty) process.stdin.off('data', onKey).setRawMode(!!wasRaw).pause()
  }
}
main()
  .then((code) => {
    process.exitCode = code
  })
  .catch(() => {
    console.error('Glide CLI failed. See glide --help.')
    process.exitCode = 2
  })
