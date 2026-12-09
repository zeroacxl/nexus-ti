<<<<<<< HEAD
# Nexus TI — preparação para nuvem

> **EM DESENVOLVIMENTO. Não publicar no Render nem usar dados reais.**

Esta cópia está organizada para um repositório **privado** no GitHub. A interface de login é apenas uma prévia: **a API antiga não está protegida pelo login**. Não é uma versão pronta para acesso público.

## Estado atual

- Configuração pública Firebase e prévia de login por e-mail e senha.
- Esboço de perfis e regras de segurança; `firestore.rules` nega todo acesso.
- Faltam integração e proteção da API, migração da persistência ao Firestore, perfis e testes de segurança.
- Firebase Authentication contém contas, mas elas não ganham permissão automaticamente.
- PDFs na versão final deverão ser baixados no dispositivo, sem armazenamento central.

## Como guardar no GitHub

Crie um repositório **Private**. Extraia o ZIP em uma pasta nova, selecione o conteúdo (incluindo arquivos ocultos como `.gitignore`) e envie ao repositório. Não inclua dados reais, PDFs, banco, backups, senhas ou credenciais de conta de serviço.

**Não conecte ao Render** e não ative deploy automático até que a integração esteja pronta e seja testada. Mantenha o servidor e backups atuais como fonte oficial.

## Desenvolvimento local

Requer Node 24. Instale com `npm ci` e verifique com `npm run check`. A prévia do login é `previa-login.html` em modo Vite, mas não controla o aplicativo legado nem autoriza acesso aos dados. O código legado ainda serve API sem autenticação. Use apenas dados fictícios em ambiente isolado.
=======
# nexus-ti
>>>>>>> c51d2c41093e1ac5415faff847f846cb3b3dbebc
