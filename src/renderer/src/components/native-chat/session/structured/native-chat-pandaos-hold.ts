import { useSyncExternalStore } from 'react'
import { translate } from '@/i18n/i18n'
import type { NativeChatComposerNotice } from '../../composer/controls/native-chat-composer-notice'

const held = new Set<string>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A chat whose conversation PandaOS is still writing shows its history without a composer. */
export function holdNativeChatForPandaOs(sessionId: string, hold: boolean): void {
  if (held.has(sessionId) === hold) {
    return
  }
  if (hold) {
    held.add(sessionId)
  } else {
    held.delete(sessionId)
  }
  for (const listener of listeners) {
    listener()
  }
}

export function useNativeChatPandaOsHold(sessionId: string): boolean {
  return useSyncExternalStore(subscribe, () => held.has(sessionId))
}

export function pandaOsHoldNotice(): NativeChatComposerNotice {
  return {
    key: 'pandaos-hold',
    kind: 'host',
    tone: 'muted',
    text: translate(
      'components.native-chat.pandaOsHold',
      'Running in PandaOS. Read only until it finishes there.'
    )
  }
}
