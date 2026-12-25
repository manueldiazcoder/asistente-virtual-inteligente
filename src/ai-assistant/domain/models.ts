/**
 * ==============================================================================
 * CAPA 1: DOMAIN (src/features/ai-assistant/domain/)
 * El núcleo de la lógica de negocio, agnóstico a frameworks y herramientas externas.
 * ==============================================================================
 */

export type Role = "system" | "user" | "assistant";

export interface Message {
  id: string;
  role: Role;
  content: string;
  timestamp: number;
}

/*
 * El transporte de IA es un PUERTO: el dominio solo exige esta forma.
 * Quién lo implementa (hoy, el proxy contra POST /api/chat) es asunto de
 * infrastructure — ADR-0001. El cliente no maneja API keys: la key vive
 * solo en el servidor (ADR-0003).
 */
export interface IAIService {
  /** Envía el historial y entrega la respuesta del servidor trozo a trozo. */
  sendMessage(
    messages: Message[],
    onToken: (token: string) => void
  ): Promise<void>;
}

/*
 * ==============================================================================
 * PERFILES: la configuración que convierte el motor genérico en un asistente
 * concreto. El dominio define la FORMA; los datos viven en
 * src/ai-assistant/profiles/ (uno por asistente). El motor no conoce ningún
 * dominio en particular: solo lee el perfil activo.
 * ==============================================================================
 */

/** Respuesta simulada del modo demo (sin API key), disparada por palabras clave. */
export interface DemoReply {
  /** Palabras clave en minúsculas que aparecen en el mensaje del usuario. */
  keywords: string[];
  response: string;
}

/** Tarjeta destacada del sidebar (p. ej. reporte de vientos). */
export interface SidebarHighlight {
  /** Clave de icono; la UI la mapea a un componente. */
  icon: string;
  label: string;
  value: string;
  caption: string;
  /** 0–100; si se omite no se renderiza la barra de progreso. */
  progressPercent?: number;
}

export interface SidebarItem {
  /** Clave de icono; la UI la mapea a un componente (el dominio no ve React). */
  icon: string;
  title: string;
  subtitle: string;
}

export interface SidebarSection {
  title: string;
  items: SidebarItem[];
}

/** Identidad, conocimiento y contenido de un asistente concreto. */
export interface AssistantProfile {
  /** Identificador estable, usado por la variable de entorno y (futuro) por la API. */
  id: string;
  /** Nombre completo visible, p. ej. "Asistente Base". */
  name: string;
  /** Si `name` contiene esta parte, el sidebar la resalta en color de marca. */
  brandAccent?: string;
  /** Subtítulo de la landing. */
  tagline: string;
  /** Párrafo introductorio de la landing. */
  description: string;
  /** Modal "Sobre ..." de la landing: título y párrafos propios. */
  aboutTitle: string;
  about: string[];
  /** Modal de bienvenida al entrar al chat. */
  welcomeTitle: string;
  welcomeParagraphs: string[];
  /** Primer mensaje del chat. */
  welcomeMessage: string;
  inputPlaceholder: string;
  emptyStateText: string;
  footerNote: string;
  /** El cerebro: conocimiento y reglas del asistente. */
  systemPrompt: string;
  /** Panel lateral contextual (opcional: sin él no se renderiza el sidebar). */
  sidebar?: {
    tagline?: string;
    highlight?: SidebarHighlight;
    sections?: SidebarSection[];
  };
  /** Respuestas del modo demo, en orden de prioridad. */
  demoReplies: DemoReply[];
  /** Respuesta del modo demo cuando ninguna palabra clave coincide. */
  fallbackReply: string;
}
