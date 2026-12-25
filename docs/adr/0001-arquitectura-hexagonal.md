# ADR-0001: Arquitectura hexagonal (puertos y adaptadores)

- **Estado:** Aceptado
- **Fecha:** 2026-12-24
- **Relacionado con:** Fase 1 del PRD (base transversal)

## Contexto

El chatbot nació con la lógica de IA llamada directamente desde los
componentes React: cambiar de proveedor, testear el streaming o extraer
el conocimiento de Calima exigía tocar la UI. El proyecto tiene además
dos propósitos: funcionar como demo real y servir de evidencia de
arquitectura en un portafolio.

## Decisión

Separar el código en cuatro capas con dependencias hacia adentro
(el dominio nunca importa de las capas exteriores):

- **domain** (`domain/`): contratos puros — `Message`, `IAIService`
  (el puerto), `AssistantProfile`. Sin imports de React, red ni SDKs.
- **application** (`application/`): estado y flujos (`useChatService`).
- **infrastructure** (`infrastructure/`): adaptadores que implementan
  el puerto (hoy: `ProxyAIService` contra `POST /api/chat`; también el
  registro de modelos `ai-models.ts`).
- **presentation** (`presentation/`): componentes React; solo hablan con
  el hook y los tipos del dominio.

El único contrato entre el mundo de la IA y el resto del código es
`IAIService.sendMessage(...)`.

## Alternativas consideradas

- **MVC clásico / módulo único:** menos archivos, pero el dominio queda
  acoplado a React y a la red: cambiar de transporte obligaría a
  reescribir componentes.
- **Paquetes npm separados (workspaces):** sobre-ingeniería para una
  SPA; se revisaría solo si la plantilla se publica como paquete.

## Consecuencias

- ✔ Los tests de lógica corren en Node, sin DOM ni red.
- ✔ Cambiar el transporte de IA toca un solo archivo (el adaptador).
- ✔ El puerto `IAIService` absorbió el cambio de BYOK a proxy sin tocar
  la UI (ADR-0003).
- ✘ Hay más archivos y ceremonia de imports que un chatbot simple
  necesita. Se acepta a cambio de la trazabilidad para el portafolio.
