// Isolamento da apresentação comercial, também quando o endereço é aberto direto (fora do iframe): sem a origem da Central, sem
// cookie e sem chamadas de rede. Sem dependências: o next.config.ts importa daqui, porque a política geral dele venceria a da rota.
export const POLITICA_APRESENTACAO = "sandbox allow-scripts allow-popups; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https:; img-src 'self' https: data:; media-src 'self' https: data:; font-src 'self' https: data:; frame-ancestors 'self'";
