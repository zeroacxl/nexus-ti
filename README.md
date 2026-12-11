# Nexus TI

Aplicativo de inventário com modo local e cloud Firebase. O backup local permanece sob controle do administrador; esta implementação não acessa nem importa o backup real automaticamente.

## Importação completa de backup para Firestore

Em **Ajustes → Backup / Importação para Firebase**, um administrador Firebase ativo pode selecionar o JSON exportado pela instalação local. O importador valida `versao: 1`, mostra contagens do arquivo, Firestore e resultado mesclado, e só grava após confirmação explícita.

O serviço usa Firebase Client SDK e a sessão corrente; perfil e regras verificam administrador ativo. Não usa Firebase Storage, service account nem segredo privilegiado no navegador. As coleções e documentos são criados automaticamente no primeiro `set` do Firestore; não é necessário criá-los manualmente no Console.

### Mapeamento exato Firestore → schema da aplicação

| Coleção/documento                | Conteúdo                                                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `nexusConfig/current`            | `versao` e `config` completa, incluindo listas, locais e preferências.                                                              |
| `nexusSequences/current`         | `termoSeq` por mês e `manutencaoSeq`.                                                                                               |
| `nexusPatterns/{chave}`          | Um padrão por documento; `record` guarda o objeto integral e `id` guarda o ID de negócio original.                                  |
| `nexusCounts/{AAAA-MM}`          | Metadados da contagem mensal (sem array de itens).                                                                                  |
| `nexusCountItems/{chave}`        | Um registro por item e mês: `month`, ID original e `record` integral, preservando histórico mensal.                                 |
| `nexusAssets/{chave}`            | Visão agregada por ativo: ID original, meses associados e registro mais recente completo.                                           |
| `nexusTerms/{chave}`             | Um termo por documento, objeto completo em `record`.                                                                                |
| `nexusMaintenance/{chave}`       | Uma manutenção por documento, objeto completo em `record`.                                                                          |
| `nexusAudit/{chave}`             | Um evento de auditoria por documento, objeto completo em `record`.                                                                  |
| `nexusData/current`              | Marcador de versão/schema e auditoria da migração, escrito por último; não contém o banco integral.                                 |
| `maquinas/{id}` e `modelos/{id}` | Espelhos legados de ativos e padrões para compatibilidade com leitores existentes. O dado canônico permanece nas coleções `nexus*`. |

As chaves técnicas das coleções de entidades são determinísticas e derivadas do tipo e ID original; o ID de negócio e todos os campos opcionais continuam dentro do documento. Itens de contagem são endereçados por mês e ID para que o mesmo ativo possa manter seu histórico mensal.

- O importador faz merge por ID, preserva campos/históricos existentes e não apaga documentos durante a importação. Listas `responsaveisTI`, `locais`, `tipos` e `statusLista` são unidas sem duplicatas equivalentes; sequências usam o maior valor entre backup e nuvem.
- As gravações são `writeBatch` do Client SDK em grupos de até 350 documentos e aproximadamente 6 MiB estimados por lote. Cada documento canônico é limitado a 750 KiB; arquivos até 50 MiB são aceitos, desde que nenhum documento individual ultrapasse esse limite.
- Uma falha após alguns lotes é informada; a mesma importação pode ser repetida sem duplicar registros. O marcador `nexusData/current` só é atualizado após os lotes. A conclusão relê todas as coleções, recompõe o schema e compara contagens.
- No login cloud, Nexus relê as coleções normalizadas e reconstitui o mesmo objeto que as telas usam. O schema antigo `nexusData/current.database` e as coleções legadas são lidos como fonte de compatibilidade e mesclados sem sobrepor os dados canônicos mais recentes.
- As alterações feitas na aplicação cloud também são gravadas no mesmo mapeamento. Exclusões iniciadas na UI são reconciliadas no salvamento normal; o caminho de importação não executa exclusões.

O modo local continua usando seu IndexedDB/armazenamento local e a importação JSON local existente. O navegador não lê arquivos de outra origem automaticamente: exporte o backup local e selecione-o manualmente na área de Ajustes.

## Segurança e implantação

- Firebase Web usa variáveis `VITE_FIREBASE_*` no build; `.env.example` lista apenas os nomes. Não incluir credenciais administrativas.
- `firestore.rules` e `firestore.regras-em-teste.rules` permitem as coleções `nexus*` somente para admin ativo. Listagem e gravação são negadas para anônimos, usuários comuns e perfis inativos; coleções desconhecidas permanecem bloqueadas. Regras versionadas no repositório não são automaticamente publicadas no Firebase Console.
- O backup real e dados pessoais não fazem parte do repositório. Os testes usam apenas dados fictícios.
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

`npm run check` verifica formatação, testes, build e sintaxe Node. A fixture fictícia em `tests/firestore-backup-plan.test.js` cobre 48 locais, 12 padrões, sete itens em novembro de 2026, cinco manutenções, 14 termos e quatro eventos de auditoria; também testa idempotência, mesclagem, mapeamento para coleções e reconstituição do schema de UI.

Para executar os testes das regras, inicie o Firebase Emulator com Firebase CLI e runtime Java compatível:

```sh
npx firebase-tools emulators:start --only firestore --project demo-nexus-ti
# Em outro terminal:
npm run test:rules
```

Os testes do Emulator usam somente registros fictícios no projeto `demo-nexus-ti`. Se Emulator/Java não estiver disponível, não considere as regras aprovadas para produção.

A transferência real depende da revisão/publicação controlada das regras e da ação do administrador após o deploy. Nenhuma importação real foi executada por este repositório.
