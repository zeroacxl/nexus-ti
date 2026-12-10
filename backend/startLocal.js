'use strict';

// Inicia explicitamente o servidor legado para a rede local. O próprio servidor
// ainda bloqueia qualquer execução em Render ou NODE_ENV=production.
process.env.NEXUS_LOCAL_APP = 'true';
require('./server');
