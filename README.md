# Nexus TI

Aplicativo de inventário em migração controlada. A tela de login pode ser hospedada como site estático no Render; o inventário e a importação real permanecem bloqueados até que as regras sejam aprovadas. O ambiente local e seus backups continuam sendo a fonte oficial.

## Barreiras de segurança atuais

- `npm run build` gera somente a tela de acesso. O formulário usa Firebase Authentication para e-mail/senha e recuperação; após autenticar, o acesso ao inventário continua bloqueado até validar perfil e regras.
- A configuração Firebase Web é lida de variáveis `VITE_FIREBASE_*` no momento do build. Preencha-as no ambiente do Render; `.env.example` lista os nomes sem valores. Nunca use credenciais do Admin SDK no site.
- `firebase.json` aponta para `firestore.rules`, que nega toda leitura e escrita. **Não publique estas regras candidatas como produção.**
- `firestore.regras-em-teste.rules` contém uma política candidata para o Emulator: perfis ativos, permissões por função, validação estrita de máquinas/modelos e negação de coleções desconhecidas. Ela não está ativa no projeto real e ainda precisa passar os testes do Emulator.
- Os testes do Emulator criam apenas perfis, máquinas e modelos fictícios no projeto `demo-nexus-ti`; não contêm nem importam dados da Secretaria.
- O backend legado não inicia quando `RENDER` está definido ou `NODE_ENV=production`, porque suas rotas antigas não validam tokens Firebase. A CSP desse servidor permite apenas os endpoints necessários do Firebase Auth/Firestore.
- Para autenticação e recuperação funcionarem no navegador, e-mail/senha precisa estar habilitado no Firebase Authentication e o domínio de teste deve ser autorizado. A sessão autenticada ainda não abre o inventário.
- PDFs de termos e manutenção são baixados pelo navegador. O endpoint de envio/armazenamento no servidor foi removido.
- Após autenticar, há uma importação manual de backup JSON: a prévia é local ao navegador; o botão de envio só habilita para perfil admin ativo e regras aprovadas. Importa apenas máquinas e padrões, pede confirmação e ignora IDs existentes. Não é sincronização contínua.
- O importador não envia nada até uma ação explícita, e as regras de produção atuais negam tudo; por isso a transferência real ainda está bloqueada. Não há interface funcional para administrar perfis.

## Desenvolvimento e verificações

Requer Node >=24.12.0 (configurado em `package.json` e no blueprint do Render). O `npm test` verifica as barreiras locais; `npm run check` verifica formatação, testes, build seguro e sintaxe Node.

```sh
npm ci
npm run dev
# Aplicação legada somente para desenvolvimento local: http://localhost:5173/local.html
npm test
npm run check
```

Para executar testes reais de regras, instale/tenha o Firebase CLI e um runtime Java compatível com o Emulator. Em um terminal:

```sh
npx firebase-tools emulators:start --only firestore --project demo-nexus-ti
```

Em outro terminal:

```sh
npm run test:rules
```

O teste injeta as regras candidatas e cria dados fictícios no Emulator. **Não foi possível executar esse Emulator neste ambiente de trabalho**, que não possui Java nem acesso autenticado ao projeto Firebase; portanto, a política candidata ainda não está aprovada para uso real.

O build padrão (`npm run build`) entrega login Firebase e a ferramenta manual de importação, disponível somente depois que um perfil admin puder ser validado. Para mover a base local, exporte `Backup JSON` na aplicação local, abra a página hospedada, selecione o arquivo, revise a prévia e confirme. O navegador não consegue ler o armazenamento de outra origem automaticamente; não há sincronização silenciosa.

A transferência real continua bloqueada enquanto as regras de produção negarem acesso e as regras candidatas não tiverem passado pelo Emulator. A ferramenta só envia máquinas e padrões de reconhecimento, ignora documentos com IDs existentes e não inclui termos, manutenções ou PDFs.

A aplicação antiga pode ser compilada e iniciada apenas localmente:

```sh
npm run build:local
npm run start:local
```

`build:local` é bloqueado quando a variável `RENDER` está definida. Não use esse build em hospedagem, não exponha o backend legado à internet e não interprete a tela de login como proteção da API local.

## Antes de ativar ou publicar

1. Revogar no Firebase/Google Cloud qualquer chave de serviço compartilhada anteriormente. Não há chave privada neste repositório, mas isso não confirma a revogação da chave exposta antes.
2. Rodar e corrigir todos os testes do Emulator, inclusive casos negativos, antes de alterar `firestore.rules`.
3. Criar o perfil do primeiro administrador por procedimento controlado no Console; nunca permitir que o cliente escolha a própria função. Depois implementar e testar a administração de perfis.
4. Adaptar o cliente para as coleções `maquinas` e `modelos`, com auditoria e timestamps de servidor, sem migrar dados até a aprovação independente das regras.
5. Só então preparar uma implantação de teste sem dados institucionais. Não criar dados reais na nuvem nesta etapa.

As chaves de configuração do Firebase Web são públicas por natureza e não substituem as regras de segurança. Não adicionar credenciais administrativas nem dados/backups da Secretaria ao repositório.
