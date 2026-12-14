// Every platform adapter must implement these operations, or record a concrete
// platform limitation. Keep IPC allowlists and mobile parity checks in sync.
const callChannels = [
  'bootstrap', 'directory:list', 'chat', 'world:enter', 'world:leave', 'world:books', 'world:quotes',
  'focus:new', 'focus:close', 'focus:order', 'navigate', 'list', 'path:stat', 'file:info', 'file:read', 'file:save', 'file:create',
  'grep:search', 'grep:cancel',
  '@-get', '@-set', 'folder-menu:list', 'folder-menu:run',
  'file:move', 'file:copy', 'file:trash', 'file:external', 'file:reveal', 'clipboard:path', 'clipboard:text', 'choose',
  'editor:language-rule', 'editor:language-feedback', 'markdown:image', 'shell:path',
  'choose:save', 'settings:save', 'config:open', 'config:reload', 'avatar:get', 'avatar:set', 'avatar:reset', 'words:save', 'plugins', 'circus',
  'external', 'mail', 'merch', 'house:credentials', 'words:read', 'offering:piece', 'window:close', 'verse:catalog', 'verse:chapter', 'verse:get',
  'verse:random', 'verse:commentary', 'keys:run', 'keys:shell', 'keys:save',
  'terminal:open', 'terminal:external', 'terminal:close', 'terminal:run', 'terminal:layout', 'shell:prefix', 'shell:settings', 'shell:covenant', 'shell:exodus',
  'name:create', 'prefix:list', 'prefix:set', 'exodus:first-root', 'song:control', 'song:video', 'screen-recording:toggle',
  'environment:get', 'environment:save',
  'binnamon:sync',
];
const eventChannels = ['command', 'open', 'terminal', 'navigation', 'anchor-changed', 'directory-changed', 'binnamon:changed', 'error', 'song:state', 'merch:page', 'screen-recording:status', 'exodus:state'];
module.exports = { callChannels, eventChannels };
