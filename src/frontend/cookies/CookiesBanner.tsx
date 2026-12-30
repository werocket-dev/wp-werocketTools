import { useEffect, useState } from 'react'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { IconCookie, IconSettings, IconX } from '@tabler/icons-react'
import { cn } from '@/lib/utils'
import { type CookiesSettings } from '@/lib/types'
import { getKlaroManager, hasConsented } from './klaro-client'
import { ACCENT_TEXT, cookiesThemeStyle } from './theme'

interface Props {
  config: CookiesSettings
  onOpenSettings: () => void
  onDismiss: () => void
}

const POSITION_CLASSES: Record<string, string> = {
  'bottom-left':  'fixed bottom-4 left-4 right-4 sm:right-auto max-w-md',
  'bottom-right': 'fixed bottom-4 right-4 left-4 sm:left-auto max-w-md',
  'top-left':     'fixed top-4 left-4 right-4 sm:right-auto max-w-md',
  'top-right':    'fixed top-4 right-4 left-4 sm:left-auto max-w-md',
  'center':       'fixed inset-x-4 bottom-4 max-w-3xl mx-auto',
}

const ANIMATION_CLASSES: Record<string, string> = {
  'bottom-left':  'animate-in fade-in slide-in-from-bottom-4 duration-500',
  'bottom-right': 'animate-in fade-in slide-in-from-bottom-4 duration-500',
  'top-left':     'animate-in fade-in slide-in-from-top-4 duration-500',
  'top-right':    'animate-in fade-in slide-in-from-top-4 duration-500',
  'center':       'animate-in fade-in slide-in-from-bottom-4 duration-500',
}

export function CookiesBanner({ config, onOpenSettings, onDismiss }: Props) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (hasConsented(config.cookie_name)) return
    getKlaroManager().then(manager => {
      if (manager?.confirmed) return
      setTimeout(() => setVisible(true), 400)
    })
  }, [config.cookie_name])

  async function acceptAll() {
    const manager = await getKlaroManager()
    if (manager) {
      manager.changeAll(true)
      manager.saveAndApplyConsents()
    }
    setVisible(false)
    onDismiss()
  }

  async function declineAll() {
    const manager = await getKlaroManager()
    if (manager) {
      manager.changeAll(false)
      manager.saveAndApplyConsents()
    }
    setVisible(false)
    onDismiss()
  }

  if (!visible) return null

  const title = config.texts.notice_title || 'Gestion des cookies'
  const description = config.texts.notice_description || ''
  const acceptText = config.texts.accept_all || 'Tout accepter'
  const declineText = config.texts.decline_all || 'Tout refuser'
  const settingsText = config.texts.settings || 'Paramètres'
  const privacyText = config.texts.privacy_policy || 'Politique de confidentialité'
  const privacyUrl = config.texts.privacy_policy_url
  const imprintText = config.texts.imprint || 'Mentions légales'
  const imprintUrl = config.texts.imprint_url

  const legalLinks = [
    privacyUrl ? { url: privacyUrl, text: privacyText } : null,
    imprintUrl ? { url: imprintUrl, text: imprintText } : null,
  ].filter((l): l is { url: string; text: string } => l !== null)

  const renderLegalLinks = (className: string) =>
    legalLinks.map((link, i) => (
      <span key={link.url}>
        {i === 0 ? ' ' : ' · '}
        <a href={link.url} target="_blank" rel="noopener noreferrer" className={className}>
          {link.text}
        </a>
      </span>
    ))

  const renderDescription = () =>
    config.html_texts
      ? <span dangerouslySetInnerHTML={{ __html: description }} />
      : description

  const hasSecondaryButtons = !config.hide_learn_more || !config.hide_decline_all

  const buttons = (
    <div className={cn(
      'flex flex-col gap-2 w-full',
      config.flip_buttons && 'flex-col-reverse'
    )}>
      <Button className="w-full" onClick={acceptAll}>
        {acceptText}
      </Button>
      {hasSecondaryButtons && (
        <div className="flex items-center gap-2">
          {!config.hide_learn_more && (
            <Button variant="outline" className="flex-1" onClick={onOpenSettings}>
              <IconSettings className="shrink-0" />
              {settingsText}
            </Button>
          )}
          {!config.hide_decline_all && (
            <Button variant="ghost" className="flex-1" onClick={declineAll}>
              <IconX className="shrink-0" />
              {declineText}
            </Button>
          )}
        </div>
      )}
    </div>
  )

  if (config.notice_as_modal) {
    return (
      <Dialog open onOpenChange={open => !open && onDismiss()}>
        <DialogContent
          showCloseButton={false}
          className={cn('sm:max-w-lg', config.theme === 'dark' && 'dark')}
          style={cookiesThemeStyle(config)}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IconCookie className={cn('size-5', ACCENT_TEXT)} />
              {title}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {renderDescription()}
              {renderLegalLinks(cn('underline underline-offset-2', ACCENT_TEXT))}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {buttons}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Card
      role="dialog"
      aria-labelledby="werocket-cookies-title"
      aria-describedby="werocket-cookies-description"
      className={cn(
        'z-[9999]',
        POSITION_CLASSES[config.position] ?? POSITION_CLASSES['bottom-right'],
        ANIMATION_CLASSES[config.position] ?? ANIMATION_CLASSES['bottom-right']
      )}
    >
      <CardHeader>
        <CardTitle id="werocket-cookies-title" className="flex items-center gap-2">
          <IconCookie className={cn('size-5', ACCENT_TEXT)} />
          {title}
        </CardTitle>
        <CardDescription id="werocket-cookies-description" className="leading-relaxed">
          {renderDescription()}
          {renderLegalLinks(cn('underline underline-offset-2 hover:opacity-80', ACCENT_TEXT))}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        {buttons}
      </CardFooter>
    </Card>
  )
}
