# Nexus TI

Aplicativo de inventário com modo local e uma interface cloud em Firebase. O backup local permanece sob controle do administrador; esta implementação não acessa nem importa o backup real automaticamente.

## Importação completa de backup para Firestore

Em **Ajustes → Backup / Importação para Firebase**, um administrador Firebase ativo pode selecionar no navegador o arquivo JSON exportado pela instalação local. O importador valida `versao: 1`, mostra contagens do arquivo, do Firestore e da mesclagem, e só grava depois de uma confirmação explícita.

O serviço usa apenas Firebase Client SDK e a sessão atual. A política de acesso verifica novamente o perfil `admin` ativo; não há credenciais de service account no navegador. A transferência requer que as regras correspondentes estejam publicadas no projeto Firebase e que o navegador esteja conectado.

### Mapeamento cloud

- O documento `nexusData/current` guarda o banco completo usado pela aplicação: `versao`, `config`, `contagens` e seus itens, `padroes`, `termoSeq`, `manutencaoSeq`, `manutencoes`, `termos` e `auditoria`. Campos opcionais e históricos são preservados pelo merge profundo.
- Para manter compatibilidade com leitores existentes, máquinas agregadas por ID e meses inventariados são espelhadas em `maquinas/{id}`; padrões são espelhados em `modelos/{id}`. As demais entidades e suas propriedades completas permanecem no documento canônico.
- Em conflitos, dados cloud existentes prevalecem nos campos escalares, campos ausentes são preenchidos pelo backup e listas/históricos são unidos sem apagar valores atuais. `responsaveisTI`, `locais`, `tipos` e `statusLista` são unidas sem duplicatas equivalentes. Sequências usam o maior valor.
- IDs existentes são preservados. Quando um registro não tem ID, é preparado um identificador determinístico a partir do conteúdo e posição para permitir repetição idempotente.
- A gravação canônica é transacional. O espelhamento é dividido em lotes seguros. Uma falha parcial é reportada e permite repetir o mesmo arquivo; a conclusão inclui uma releitura do Firestore e comparação de contagens.
- O documento canônico é limitado a 750 KiB para permanecer abaixo do limite do Firestore. Backups maiores são recusados antes da gravação; a aplicação não divide nem descarta silenciosamente dados.

A leitura cloud pela aplicação hidrata o mesmo schema que as telas usam após login/reload. O fluxo local continua usando seu armazenamento local/API e a importação JSON local existente. O navegador não lê automaticamente arquivos de outra origem: exporte o backup local e selecione-o manualmente na área de Ajustes.

## Segurança e implantação

- O Firebase Web usa variáveis `VITE_FIREBASE_*` no build; `.env.example` lista apenas os nomes. Não use credenciais do Admin SDK no site.
- `firestore.rules` e `firestore.regras-em-teste.rules` incluem acesso ao documento canônico somente para administrador ativo, bloqueiam listagem e exclusão desse documento e negam coleções desconhecidas. As regras devem passar pelo Emulator e ser publicadas de forma controlada antes de qualquer importação real. Alterações no repositório **não publicam** regras no Console Firebase.
- O backup real e dados pessoais não fazem parte do repositório. Use somente fixtures fictícias nos testes.
- O backend legado não inicia quando `RENDER` está definido ou `NODE_ENV=production`, porque suas rotas antigas não validam tokens Firebase. Não exponha o backend legado à internet.
- PDFs de termos e manutenção são baixados pelo navegador; não há envio desses documentos para o servidor.

## Desenvolvimento e verificações

Requer Node >=24.12.0 (configurado em `package.json` e no blueprint do Render).

```sh
npm ci
npm run dev
# Aplicação legada somente para desenvolvimento local: http://localhost:5173/local.html
npm test
npm run check
```

`npm run check` verifica formatação, testes, build e sintaxe Node. A fixture `tests/firestore-backup-plan.test.js` é integral, mas inteiramente fictícia; testa 48 locais, 12 padrões, sete itens em novembro de 2026, cinco manutenções, 14 termos e quatro eventos de auditoria, além de merge idempotente e preservação de campos opcionais.

Para os testes das regras, inicie o Firebase Emulator com Firebase CLI e runtime Java compatível:

```sh
npx firebase-tools emulators:start --only firestore --project demo-nexus-ti
# Em outro terminal:
npm run test:rules
```

Os testes de regras criam somente registros fictícios no projeto `demo-nexus-ti`. Se Emulator/Java não estiver disponível, registre a limitação e não considere a política aprovada para produção.

O build hospedado e a configuração Firebase devem ser revisados antes de ativar a importação. Após merge/deploy e publicação das regras aprovadas, o administrador selecionará o arquivo real e confirmará a transferência no navegador. Nenhuma importação real foi executada por este repositório.

## Builds locais e cautelas operacionais

```sh
npm run build:local
npm run start:local
```

`build:local` é bloqueado quando a variável `RENDER` está definida. Não use esse build em hospedagem. As chaves de configuração do Firebase Web são públicas por natureza e não substituem as regras de segurança. Não adicionar credenciais administrativas nem dados/backups institucionais ao repositório.
