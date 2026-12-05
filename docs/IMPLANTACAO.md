> 🇺🇸 English: [SELF_HOSTING.md](SELF_HOSTING.md)

# Implantação segura

## Beta pública

Use `ANKI_STUDIO_MODE=public`, HTTPS e uma origem própria para o Anki Studio. O perfil público usa IndexedDB e as chaves informadas por cada visitante. Mantenha o ambiente separado do homelab e monte somente os dados necessários ao serviço. Controle tráfego e consumo também na borda da implantação.

O servidor encaminha as chaves de IA ou voz aos provedores escolhidos e processa o material enviado para cada ação. As chaves ficam na sessão do navegador por padrão. A opção de lembrar mantém a chave nesse navegador entre sessões. Exporte os dados antes de limpar o armazenamento do navegador ou trocar de origem.

## Homelab privado

1. Crie a pasta de dados com `install -d -m 700 data`. Preserve o `data/acesso.json` de uma instalação existente. Provisione um PIN no host com `node scripts/configurar-pin.mjs` em instalações novas.
2. Defina `ANKI_STUDIO_MODE=private` e `ANKI_STUDIO_ORIGIN` com a origem canônica HTTPS em `.env.local`. Ative `ALLOW_SERVER_KEY` e integrações locais apenas conforme o uso. Mantenha o arquivo de ambiente com permissão `0600`.
3. Use um hostname dedicado e restrinja o acesso ao proxy HTTPS. Configure o proxy para substituir cabeçalhos encaminhados. O Compose publica a porta do app somente em `127.0.0.1` e monta apenas a pasta de dados. Rode `docker compose up -d --build`.
4. Verifique `/api/health` e a tela de login. Confirme que `/api/config` retorna `401` antes do login. Confira o acesso pela rede privada a partir de um segundo dispositivo autorizado.

O Compose aceita `ANKI_STUDIO_DATA_PATH`, `ANKI_STUDIO_UID`, `ANKI_STUDIO_GID`, `ANKI_STUDIO_PORT` e `ANKI_STUDIO_ENV_FILE` para definir o volume, o usuário, a porta local e o arquivo de variáveis. O usuário numérico deve ter acesso de leitura e escrita à pasta `data`. Use uma conta de serviço e mantenha o socket Docker fora do contêiner.

Em manutenção local, `ANKI_STUDIO_LOCAL_HTTP=true` permite uma origem HTTP de loopback, por exemplo `http://127.0.0.1:3001`. Para chegar a essa implantação de outra máquina, use encaminhamento local por SSH para a mesma porta. Em produção com proxy HTTPS, habilite `ANKI_STUDIO_TRUSTED_IP_HEADER` somente quando o proxy remover e recriar esse cabeçalho.

Ative `ANKI_STUDIO_TUNNEL_ENABLED` apenas em instalações privadas com origem HTTPS, caso você tenha optado pelo túnel interno. Instale previamente o `cloudflared` por um canal confiável e configure `ANKI_STUDIO_CLOUDFLARED_PATH` se necessário.

A exportação `.apkg` aceita até 8 MiB de requisição e 5 MiB de mídia decodificada. Divida exportações maiores em lotes.

## Backup e restauração

Faça backup com o serviço parado ou a partir de um snapshot consistente. Guarde o diretório `data` com permissões restritas e exclua os arquivos de sessão da cópia que retornará à produção. O arquivo de acesso e os dados de estudo são sensíveis. Guarde as variáveis de ambiente separadamente.

Restaure primeiro em uma pasta isolada com `0700` nos diretórios e `0600` nos arquivos. Aponte outra instância para a cópia usando uma porta de loopback diferente. Confirme o login, confira as abas e o histórico e encerre a instância de teste antes de retomar o tráfego normal.
