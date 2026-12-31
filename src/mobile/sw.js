// Service worker do OMNI no celular: só mostra avisos e, no toque, traz a página de volta na
// conversa. Não guarda nada em cache — a página sempre vem do PC.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));
// Web Push: o PC manda o aviso cifrado pelo serviço de push do navegador (chega com a página fechada).
// A mesma `tag` da página faz um aviso trocar o outro em vez de aparecer duas vezes.
self.addEventListener("push", (evento) => {
  let dados = {};
  try { dados = evento.data ? evento.data.json() : {}; } catch { dados = { corpo: evento.data ? evento.data.text() : "" }; }
  evento.waitUntil(self.registration.showNotification(dados.titulo || "OMNI AGENTS", {
    body: dados.corpo || "", tag: dados.tag || undefined, icon: "/icon-192.png", badge: "/favicon.png",
    data: { url: dados.url || "/" }, vibrate: [120, 60, 120],
  }));
});
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = (evento.notification.data && evento.notification.data.url) || "/";
  evento.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
    const aberta = janelas[0];
    if (!aberta) return self.clients.openWindow(url);
    return aberta.focus().then((janela) => (janela.navigate ? janela.navigate(url) : janela));
  }));
});
