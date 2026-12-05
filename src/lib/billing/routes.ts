/**
 * Caminhos das rotas do plano hosted, compartilhados entre servidor e interface.
 * O Better Auth fica em /api/account/auth porque /api/auth/* já é o login por
 * PIN do modo private (e responde 404 nos outros modos).
 */
export const ACCOUNT_AUTH_BASE_PATH = "/api/account/auth";
