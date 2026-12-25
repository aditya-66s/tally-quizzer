import { chatOnce } from './ai/openrouter'
import { aiSettings } from './ai/keystore'
import { requireAi } from './ai/service'
import { currentLaunchSpec } from './claude'
import { ClaudeCodeError, findClaudeCli, runClaudeCode } from './claudeCode'
import { UserError } from './services/rows'

// Asking Claude a question and getting text back: Claude Code when it is installed, else the AI
// model from the user's key. No tools: the prompt holds everything Claude needs.

export type AskTask = 'explain' | 'mistake' | 'pack'

const running = new Map<AskTask, AbortController>()

/** Who can answer on this computer. */
export const askStatus = (): { claudeCode: boolean; aiKey: boolean } => ({ claudeCode: findClaudeCli() !== null, aiKey: aiSettings().configured })

export async function askClaude(task: AskTask, prompt: string, o: { json?: boolean; timeoutMs: number; maxTokens: number }): Promise<{ text: string; by: string }> {
  if (running.has(task)) throw new UserError('Claude is already working on this. Wait for it, or stop it first.', 'BUSY')
  const cli = findClaudeCli()
  if (!cli && !aiSettings().configured) {
    throw new UserError('This needs Claude Code on this computer or an AI key (Settings → AI). You can copy the request for Claude instead.', 'NO_CLAUDE')
  }
  const ctl = new AbortController()
  running.set(task, ctl)
  try {
    if (cli) {
      const text = await runClaudeCode({ cli, spec: currentLaunchSpec(), prompt, tools: [], signal: ctl.signal, timeoutMs: o.timeoutMs })
      return { text, by: 'Claude Code' }
    }
    const ai = requireAi()
    const text = await Promise.race([
      chatOnce(ai.key, ai.model, [{ role: 'user', content: prompt }], { temperature: 0.3, maxTokens: o.maxTokens, json: o.json, timeoutMs: o.timeoutMs }),
      new Promise<never>((_, reject) => ctl.signal.addEventListener('abort', () => reject(new ClaudeCodeError('Stopped.', 'CANCELLED'))))
    ])
    return { text, by: ai.model }
  } catch (e) {
    if (e instanceof ClaudeCodeError) {
      if (e.code === 'CANCELLED') throw new UserError('Stopped. Nothing was saved.', 'CANCELLED')
      if (e.code === 'TIMEOUT') throw new UserError('Claude took too long, so Tally stopped it. Try again.', 'TIMEOUT')
      throw new UserError(e.message, e.code)
    }
    if (e instanceof UserError) throw e
    throw new UserError(`Claude couldn't answer: ${e instanceof Error ? e.message : String(e)}`, 'AI')
  } finally {
    running.delete(task)
  }
}

export const cancelAsk = (task: AskTask): void => running.get(task)?.abort()

/** The JSON object in a reply, which may come wrapped in a code fence or a sentence. */
export function jsonIn(reply: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(reply)
  const body = fenced ? fenced[1] : reply
  const from = body.indexOf('{')
  const to = body.lastIndexOf('}')
  if (from < 0 || to <= from) throw new UserError("Claude's reply had no answer Tally could read. Try again.", 'OUTPUT')
  try {
    return JSON.parse(body.slice(from, to + 1))
  } catch {
    throw new UserError("Claude's reply had no answer Tally could read. Try again.", 'OUTPUT')
  }
}
