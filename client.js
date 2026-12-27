/**
 * Client half: a header action that opens the folder containing the files
 * of the current conversation directly in the system file manager.
 */
window.__ModuleLoader__.load({
  id: '@local/file-folders',
  factory(require) {
    const React = require('react');
    const { createElement: h, Fragment, useEffect, useRef, useState } = React;

    const NS = 'fileFolders';
    const SLOT = 'conversation.session.header.actions';
    const ENTRY_ID = 'file-folders';

    const ZH = {
      button: '文件夹',
      buttonTitle: '打开本对话文件所在的文件夹',
      menuLabel: '文件夹',
      noCwd: '未找到本对话的文件位置',
      openFailed: '无法打开文件夹',
      unavailable: '当前连接不支持打开本地文件夹',
    };

    const EN = {
      button: 'Folder',
      buttonTitle: 'Open the folder containing this conversation\'s files',
      menuLabel: 'Folder',
      noCwd: 'No file folder recorded for this conversation',
      openFailed: 'Could not open the folder',
      unavailable: 'Opening local folders is not available in this connection',
    };

    function fallbackT(key) {
      return ZH[key] || key;
    }

    const FOLDER_ICON_PATH = 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z';

    function FolderIcon(size) {
      return h(
        'svg',
        {
          width: size || 15,
          height: size || 15,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { flex: 'none' },
        },
        h('path', { d: FOLDER_ICON_PATH }),
      );
    }

    const TRIGGER_STYLE = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 5,
      height: 28,
      padding: '0 9px',
      border: '1px solid transparent',
      borderRadius: 8,
      background: 'transparent',
      color: 'var(--dsw-alias-label-primary, inherit)',
      cursor: 'pointer',
      fontSize: 13,
      lineHeight: 1,
      whiteSpace: 'nowrap',
      fontFamily: 'inherit',
    };

    function createComponent({ remoteRef }) {
      return function FileFoldersAction(props) {
        const t = typeof props.t === 'function' ? props.t : fallbackT;
        const view = typeof props.useProjection === 'function'
          ? props.useProjection('fileFolders')
          : undefined;
        const targetFolder = view && typeof view.targetDir === 'string' && view.targetDir
          ? view.targetDir
          : (view && typeof view.cwd === 'string' && view.cwd ? view.cwd : '');

        const [busy, setBusy] = useState(false);
        const [message, setMessage] = useState('');
        const [resolved, setResolved] = useState({ id: '', folder: '' });
        const timerRef = useRef(null);
        const mountedRef = useRef(true);

        useEffect(function trackMount() {
          mountedRef.current = true;
          return function dispose() {
            mountedRef.current = false;
            if (timerRef.current) {
              clearTimeout(timerRef.current);
              timerRef.current = null;
            }
          };
        }, []);

        const sessionFolder = resolved.id === props.sessionId ? resolved.folder : '';
        const folder = targetFolder || sessionFolder;

        useEffect(function resolveFolder() {
          if (targetFolder) return undefined;
          const session = remoteRef.session;
          const sessionId = props.sessionId;
          if (!session || typeof session.projections !== 'function' || !sessionId) return undefined;
          let alive = true;
          (async function load() {
            try {
              const projection = await session.projections({ sessionId });
              const values = projection && projection.ok && projection.value && projection.value.values;
              const current = values && values.fileFolders;
              if (!current) return;
              const found = typeof current.targetDir === 'string' && current.targetDir
                ? current.targetDir
                : (typeof current.cwd === 'string' && current.cwd ? current.cwd : '');
              if (alive && mountedRef.current && found) setResolved({ id: sessionId, folder: found });
            } catch {
              // the click handler retries and reports failure
            }
          })();
          return function stop() { alive = false; };
        }, [targetFolder, props.sessionId]);

        const flash = function flash(text) {
          if (timerRef.current) clearTimeout(timerRef.current);
          setMessage(text);
          timerRef.current = setTimeout(function clear() {
            timerRef.current = null;
            if (mountedRef.current) setMessage('');
          }, 4000);
        };

        const openConversationFolder = async function openConversationFolder() {
          let destination = folder;
          if (!destination) {
            // A cold Session may not have this plugin's projection in its
            // baseline yet; ask the Host for the exact projection values when
            // the button is clicked.
            const session = remoteRef.session;
            const sessionId = props.sessionId;
            if (session && typeof session.projections === 'function' && sessionId) {
              try {
                const projection = await session.projections({ sessionId });
                const values = projection && projection.ok && projection.value && projection.value.values;
                const current = values && values.fileFolders;
                if (current && typeof current.targetDir === 'string' && current.targetDir) {
                  destination = current.targetDir;
                } else if (current && typeof current.cwd === 'string' && current.cwd) {
                  destination = current.cwd;
                }
              } catch {
                // fall through to the visible error
              }
            }
          }
          if (!destination) {
            flash(t('noCwd'));
            return;
          }
          if (!targetFolder && resolved.id !== props.sessionId) {
            setResolved({ id: props.sessionId, folder: destination });
          }
          const desktop = remoteRef.desktop;
          if (!desktop) {
            flash(t('unavailable'));
            return;
          }
          setBusy(true);
          setMessage('');
          try {
            if (typeof desktop.canOpen === 'function') {
              const can = await desktop.canOpen();
              if (can && can.ok === false) {
                flash(t('openFailed'));
                return;
              }
              if (can && can.ok === true && can.value === false) {
                flash(t('unavailable'));
                return;
              }
            }
            const result = await desktop.open({ path: destination });
            if (result && result.ok === false) flash(t('openFailed'));
          } catch {
            flash(t('openFailed'));
          } finally {
            if (mountedRef.current) setBusy(false);
          }
        };

        const trigger = h(
          'button',
          {
            type: 'button',
            title: folder ? t('buttonTitle') + '\n' + folder : t('noCwd'),
            'aria-label': t('buttonTitle'),
            'data-file-folders-button': '',
            disabled: busy,
            onClick: openConversationFolder,
            style: {
              ...TRIGGER_STYLE,
              opacity: busy ? 0.6 : 1,
              cursor: busy ? 'wait' : 'pointer',
            },
          },
          FolderIcon(15),
          h('span', null, t('button')),
        );

        const feedback = message
          ? h(
            'span',
            {
              role: 'alert',
              style: {
                marginLeft: 6,
                fontSize: 11,
                color: 'var(--dsw-alias-state-error-primary, #c0392b)',
                whiteSpace: 'nowrap',
              },
            },
            message,
          )
          : null;

        return h(Fragment, null, trigger, feedback);
      };
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const remoteRef = { desktop: null, session: null };

        ctx.inject(['remote', 'remote.desktopFiles'], function withDesktop(child) {
          const desktop = child.remote.desktopFiles;
          remoteRef.desktop = desktop;
          child.effect(function clearDesktop() {
            return function dispose() {
              if (remoteRef.desktop === desktop) remoteRef.desktop = null;
            };
          });
        });

        ctx.inject(['remote', 'remote.session'], function withSession(child) {
          const session = child.remote.session;
          remoteRef.session = session;
          child.effect(function clearSession() {
            return function dispose() {
              if (remoteRef.session === session) remoteRef.session = null;
            };
          });
        });

        ctx.effect(function registerLocale() {
          return ctx.locale.register(NS, { zh: ZH, en: EN });
        }, 'file-folders: locale');

        const Action = createComponent({ remoteRef });

        ctx.slots.inject(SLOT, function registerAction() {
          return ctx.slots.register(
            {
              name: SLOT,
              id: ENTRY_ID,
              order: 95,
              label: function label() { return ctx.locale.bind(NS)('menuLabel'); },
              locale: NS,
            },
            Action,
          );
        });
      },
    };
  },
});
