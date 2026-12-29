import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isAxiosError } from 'axios';
import apiClient from '@/api/client';
import { ChatIcon, CloseIcon } from '@/components/icons';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/primitives/Dialog';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { safeLocal } from '@/utils/safeStorage';

const storageKey = 'guest-ticket-access';
const endpoint = '/cabinet/guest-tickets';
type Chat = {
  id: number;
  title: string;
  closed: boolean;
  blocked: boolean;
  messages: { id: number; admin: boolean; text: string; media: boolean }[];
};

function failure(reason: unknown) {
  const status = isAxiosError(reason) ? reason.response?.status : null;
  if (status === 404) return 'support.guestExpired';
  if (status === 429) return 'support.guestLimit';
  if (status === 403) return 'support.repliesDisabled';
  return 'support.guestError';
}

export function GuestSupport() {
  const { t } = useTranslation();
  const dialog = useNativeDialog();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState(() => safeLocal.getItem(storageKey));
  const [chat, setChat] = useState<Chat>();
  const [error, setError] = useState('');
  const [readError, setReadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const panel = useRef<HTMLDivElement>(null);

  // iOS Safari can move the visual viewport without resizing the layout viewport.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    function fitViewport() {
      if (!panel.current || !viewport) return;
      panel.current.style.top = `${viewport.offsetTop + viewport.height / 2}px`;
      panel.current.style.maxHeight = `${viewport.height - 32}px`;
    }
    fitViewport();
    viewport.addEventListener('resize', fitViewport);
    viewport.addEventListener('scroll', fitViewport);
    return () => {
      viewport.removeEventListener('resize', fitViewport);
      viewport.removeEventListener('scroll', fitViewport);
    };
  }, [open]);

  const [message, setMessage] = useState('');
  const history = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !token || busy || chat?.closed) return;
    const controller = new AbortController();
    async function read() {
      if (document.hidden) return;
      try {
        const { data } = await apiClient.post<Chat>(
          `${endpoint}/read`,
          { token },
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setChat(data);
          setReadError('');
        }
      } catch (reason) {
        if (!controller.signal.aborted) setReadError(failure(reason));
      }
    }
    void read();
    const timer = window.setInterval(read, 15000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [open, token, busy, chat?.closed]);

  const lastId = chat?.messages[chat.messages.length - 1]?.id;
  useEffect(() => {
    if (history.current && open && lastId) history.current.scrollTop = history.current.scrollHeight;
  }, [lastId, open]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !message.trim()) return;
    setBusy(true);
    setError('');
    try {
      if (token) {
        const { data } = await apiClient.post<Chat>(`${endpoint}/reply`, { token, message });
        setChat(data);
      } else {
        const { data } = await apiClient.post<Chat & { token: string }>(endpoint, {
          email,
          title: subject,
          message,
        });
        const { token: key, ...created } = data;
        setTemporary(!safeLocal.setItem(storageKey, key));
        setToken(key);
        setChat(created);
        setEmail('');
        setSubject('');
      }
      setMessage('');
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-center">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-accent-400 hover:bg-accent-500/10"
          >
            <ChatIcon className="h-5 w-5" />
            {t('support.contactUs')}
          </button>
        </DialogTrigger>
        <DialogContent
          ref={panel}
          showCloseButton={false}
          className="flex max-h-[calc(100dvh-2rem)] max-w-md flex-col gap-0 overflow-hidden rounded-2xl bg-dark-900 p-0 text-start text-sm"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-dark-700/60 py-3 pe-3 ps-5">
            <ChatIcon className="h-5 w-5 shrink-0 text-accent-400" />
            <DialogTitle className="min-w-0 flex-1 truncate">{t('support.title')}</DialogTitle>
            <DialogClose
              aria-label={t('common.close')}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-dark-300 hover:bg-dark-800 focus-visible:ring-2 focus-visible:ring-accent-500"
            >
              <CloseIcon className="h-5 w-5" />
            </DialogClose>
          </div>
          <div className="space-y-4 overflow-y-auto overscroll-contain p-5">
            {chat && (
              <h3 className="break-words font-semibold">
                #{chat.id} {chat.title}
              </h3>
            )}
            <DialogDescription className="text-dark-300">
              {t(temporary ? 'support.guestTemporary' : 'support.guestHint')}
            </DialogDescription>
            {chat && (
              <div ref={history} role="log" className="max-h-64 space-y-2 overflow-auto">
                {chat.messages.map((item) => (
                  <div
                    key={item.id}
                    className={
                      item.admin
                        ? 'me-5 rounded-xl bg-accent-500/10 p-3'
                        : 'ms-5 rounded-xl bg-dark-700/60 p-3'
                    }
                  >
                    <strong className="text-xs text-accent-400">
                      {t(item.admin ? 'support.supportTeam' : 'support.you')}
                    </strong>
                    <p className="whitespace-pre-wrap break-words">{item.text}</p>
                    {item.media && <p>{t('support.guestMedia')}</p>}
                  </div>
                ))}
              </div>
            )}
            {(error || readError) && (
              <p role="alert" className="text-error-400">
                {t(error || readError)}
              </p>
            )}
            {token && !chat && !readError && !error && <p>{t('common.loading')}</p>}
            {chat?.closed || chat?.blocked ? (
              <p>{t(chat.closed ? 'support.status.closed' : 'support.repliesDisabled')}</p>
            ) : (
              (!token || chat) && (
                <form className="space-y-3" onSubmit={send}>
                  {!token && (
                    <>
                      <label className="block">
                        {t('auth.email')}
                        <input
                          className="input mt-1 text-base"
                          type="email"
                          name="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          required
                          autoComplete="email"
                          maxLength={254}
                        />
                      </label>
                      <label className="block">
                        {t('support.subject')}
                        <input
                          className="input mt-1 text-base"
                          name="title"
                          value={subject}
                          onChange={(event) => setSubject(event.target.value)}
                          required
                          pattern=".*\S.*"
                          maxLength={140}
                          placeholder={t('support.subjectPlaceholder')}
                        />
                      </label>
                    </>
                  )}
                  <label className="block">
                    {t('support.message')}
                    <textarea
                      className="input mt-1 text-base"
                      rows={3}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      required
                      maxLength={3000}
                      placeholder={t(
                        token ? 'support.replyPlaceholder' : 'support.messagePlaceholder',
                      )}
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn-primary w-full"
                    disabled={busy || !message.trim()}
                  >
                    {t(busy ? 'support.sending' : 'support.send')}
                  </button>
                </form>
              )
            )}
            {token && (
              <button
                type="button"
                disabled={busy}
                className="text-xs text-dark-300 underline"
                onClick={async () => {
                  if (!(await dialog.confirm(t('support.guestConfirm')))) return;
                  safeLocal.removeItem(storageKey);
                  setReadError('');
                  setToken(null);
                  setChat(undefined);
                  setError('');
                  setMessage('');
                  setTemporary(false);
                }}
              >
                {t('support.guestForget')}
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
