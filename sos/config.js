// Configuração PÚBLICA do Sistema de Gestão SOS.
// SUPABASE_URL e SUPABASE_ANON_KEY: endereço e chave publishable (pública por desenho; quem protege os dados é o RLS do banco).
// Deixe em branco para abrir só o MODO DEMONSTRAÇÃO (dados fictícios guardados apenas neste navegador).
window.SOS_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Permite entrar no modo demonstração mesmo com o Supabase configurado (útil para treinamento).
  PERMITIR_DEMO: true
};
