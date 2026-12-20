/** What a parsed command asks the caller to do. */
export type CommandResult =
  | { type: 'local'; action: 'help' | 'whoami'; payload: { lines: string[] } }
  | { type: 'local'; action: 'error'; payload: { text: string } }
  | { type: 'error'; action: 'unknown'; payload: { text: string } }
  | {
      type: 'firestore'
      action: 'report'
      payload: {
        reporterUid: string
        reporterHandle: string
        targetHandle: string
        resolved: boolean
        messageSnapshot: null
      }
    }
  | {
      type: 'firestore'
      action: 'poll'
      payload: { question: string; creatorUid: string; creatorHandle: string }
    }
  | { type: 'firestore'; action: 'vote'; payload: { choice: 'yes' | 'no'; voterUid: string } }
  | {
      type: 'firestore'
      action: 'suggest'
      payload: { text: string; submitterUid: string; submitterHandle: string }
    }

interface CommandContext {
  uid: string
  handle: string
  email: string
}

/**
 * The command surface, described once.
 *
 * This list is the single source of truth for both the `/help` output and the
 * command palette that opens when you type "/". Previously the only way to
 * discover a command was to already know `/help` existed; now the same data
 * drives an autocomplete, so the feature set teaches itself.
 */
export interface CommandSpec {
  /** The command token, including the leading slash. */
  name: string
  /** Argument shape shown after the name, e.g. `"Question"`. */
  args?: string
  /** One line, lowercase, no trailing period — reads well in a list. */
  hint: string
  /** Text inserted when picked from the palette (caret lands at the end). */
  insert: string
}

export const COMMANDS: CommandSpec[] = [
  { name: '/poll', args: '"Question"', hint: 'start a 24-hour flash poll', insert: '/poll "' },
  { name: '/vote', args: 'yes|no', hint: 'cast your vote on the active poll', insert: '/vote ' },
  { name: '/suggest', args: '"Idea"', hint: 'send an idea to the admins', insert: '/suggest "' },
  { name: '/report', args: '@Handle', hint: 'flag someone for admin review', insert: '/report @' },
  { name: '/whoami', hint: 'show your identity for this session', insert: '/whoami' },
  { name: '/help', hint: 'list every command', insert: '/help' }
]

/** Commands whose names start with `partial` ("/" matches everything). */
export function matchCommands(partial: string): CommandSpec[] {
  const q = partial.toLowerCase()
  return COMMANDS.filter((c) => c.name.startsWith(q))
}

const HELP_TEXT = [
  'COMMAND REFERENCE',
  ...COMMANDS.map((c) => {
    const sig = c.args ? `${c.name} ${c.args}` : c.name
    return `  ${sig.padEnd(20)}${c.hint}`
  }),
  'Type / in the message box to browse these without leaving the chat.'
]

function parseQuotedArg(args: string): string | null {
  const match = args.match(/"([^"]+)"/)
  return match ? match[1] : null
}

export function parseCommand(input: string, context: CommandContext): CommandResult {
  const trimmed = input.trim()
  const spaceIdx = trimmed.indexOf(' ')
  const command = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase()
  const args = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim()

  switch (command) {
    case '/help':
      return {
        type: 'local',
        action: 'help',
        payload: { lines: HELP_TEXT }
      }

    case '/whoami':
      return {
        type: 'local',
        action: 'whoami',
        payload: {
          lines: [
            `You are ${context.handle}. This identity resets at your next login.`,
            'Your email is never shown to anyone in the chat.'
          ]
        }
      }

    case '/report': {
      if (!args) {
        return {
          type: 'local',
          action: 'error',
          payload: { text: 'Usage: /report @Handle' }
        }
      }
      const targetHandle = args.startsWith('@') ? args.slice(1) : args
      return {
        type: 'firestore',
        action: 'report',
        payload: {
          reporterUid: context.uid,
          reporterHandle: context.handle,
          targetHandle,
          resolved: false,
          messageSnapshot: null
        }
      }
    }

    case '/poll': {
      const question = parseQuotedArg(args)
      if (!question) {
        return {
          type: 'local',
          action: 'error',
          payload: { text: 'Usage: /poll "Your question here"' }
        }
      }
      return {
        type: 'firestore',
        action: 'poll',
        payload: {
          question,
          creatorUid: context.uid,
          creatorHandle: context.handle
        }
      }
    }

    case '/vote': {
      const choice = args.toLowerCase()
      if (choice !== 'yes' && choice !== 'no') {
        return {
          type: 'local',
          action: 'error',
          payload: { text: 'Usage: /vote yes  —  or  —  /vote no' }
        }
      }
      return {
        type: 'firestore',
        action: 'vote',
        payload: { choice, voterUid: context.uid }
      }
    }

    case '/suggest': {
      const text = parseQuotedArg(args)
      if (!text) {
        return {
          type: 'local',
          action: 'error',
          payload: { text: 'Usage: /suggest "Your idea here"' }
        }
      }
      return {
        type: 'firestore',
        action: 'suggest',
        payload: {
          text,
          submitterUid: context.uid,
          submitterHandle: context.handle
        }
      }
    }

    default:
      return {
        type: 'error',
        action: 'unknown',
        payload: { text: `Unknown command: ${command}. Type / to see what's available.` }
      }
  }
}
