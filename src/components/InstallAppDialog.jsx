import { Download, ExternalLink, MoreVertical, Share2, Smartphone, X } from 'lucide-react';

export default function InstallAppDialog({ open, onClose, canInstall, onInstall, installed }) {
  if (!open) return null;
  const secure = window.isSecureContext;
  return (
    <div
      className="install-app-backdrop"
      onMouseDown={event => event.target === event.currentTarget && onClose()}
    >
      <section
        className="install-app-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-app-title"
      >
        <header>
          <i>
            <Smartphone />
          </i>
          <div>
            <small>APLICATIVO NEXUS TI</small>
            <h2 id="install-app-title">Instalar no celular</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </header>
        <div className="install-app-content">
          {installed ? (
            <div className="install-app-success">
              <Smartphone />
              <b>O Nexus TI já está instalado neste dispositivo.</b>
              <span>Abra pelo ícone disponível na tela inicial.</span>
            </div>
          ) : (
            <>
              <p>
                Instale o Nexus TI como aplicativo interno. Ele abrirá em tela cheia, terá ícone
                próprio e receberá as atualizações automaticamente.
              </p>
              {!secure && (
                <div className="install-app-warning">
                  <b>Este endereço da rede local usa HTTP.</b>
                  <span>
                    O Nexus TI funciona normalmente no navegador, mas a instalação como aplicativo
                    exige um endereço HTTPS confiável.
                  </span>
                </div>
              )}
              {canInstall && secure ? (
                <button type="button" className="install-app-primary" onClick={onInstall}>
                  <Download /> Instalar Nexus TI agora
                </button>
              ) : (
                <div className="install-app-steps">
                  <article>
                    <i>
                      <MoreVertical />
                    </i>
                    <span>
                      <b>Android — Chrome ou Edge</b>
                      <small>
                        Abra o menu do navegador e escolha “Instalar aplicativo” ou “Adicionar à
                        tela inicial”.
                      </small>
                    </span>
                  </article>
                  <article>
                    <i>
                      <Share2 />
                    </i>
                    <span>
                      <b>iPhone ou iPad — Safari</b>
                      <small>Toque em Compartilhar e depois em “Adicionar à Tela de Início”.</small>
                    </span>
                  </article>
                </div>
              )}
              <div className="install-app-address">
                <ExternalLink />
                <span>
                  <small>Servidor deste aplicativo</small>
                  <b>{window.location.origin}</b>
                </span>
              </div>
              <p className="install-app-note">
                Para uso local, conecte o aparelho à mesma rede interna do servidor. Não exponha a
                porta do Nexus TI na internet.
              </p>
            </>
          )}
        </div>
        <footer>
          <button type="button" onClick={onClose}>
            Concluir
          </button>
        </footer>
      </section>
    </div>
  );
}
