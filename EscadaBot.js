"use strict";

// =============================================================================
// FILL NUMBERS — EscadaBot
// Pipeline estruturado de decisão em 4 etapas (0 → 1 → 2 → 3).
// Arquivo independente. Não modifica bot.js, gameEngine.js nem nenhum outro módulo.
// Interface: escolherJogada(estado, jogadas) → jogada | null
// =============================================================================

const Motor = require("./gameEngine.js");
const { lcgStep } = Motor._interno;


// =============================================================================
// FUNÇÕES REUSADAS DO SENHORBOT
// Importadas por cópia controlada — comportamento original preservado.
// =============================================================================

/**
 * Remove jogadas com estrutura corrompida, referências nulas ou campos ausentes.
 * Camada de segurança defensiva — não revalida regras da engine.
 */
function filtrarJogadas(estado, jogadas) {
  if (!Array.isArray(jogadas)) return [];

  const cartasPorId     = new Map(estado.cartas.map(c => [c.id, c]));
  const quadrantesPorId = new Map(estado.quadrantes.map(q => [q.id, q]));

  return jogadas.filter(j => {
    if (j == null || typeof j !== "object")             return false;
    if (j.carta == null || typeof j.carta !== "object") return false;
    if (j.quadrante == null || typeof j.quadrante !== "object") return false;
    if (j.carta.id == null || j.carta.valor == null)    return false;
    if (j.quadrante.id == null)                         return false;
    if (!cartasPorId.has(j.carta.id))                   return false;
    if (!quadrantesPorId.has(j.quadrante.id))           return false;
    return true;
  });
}

/** Valor resultante de aplicar a carta no quadrante. */
function valorFinal(jogada) {
  return jogada.quadrante.valor + jogada.carta.valor;
}

/** Verifica se a jogada atinge exatamente o limiteMaximo. */
function ehCompletude(jogada, limiteMaximo) {
  return valorFinal(jogada) === limiteMaximo;
}

/** Retorna índice [0, n-1] usando o RNG da engine (read-only). */
function indicePorRng(estado, n) {
  const { value } = lcgStep(estado._rngState);
  return Math.floor(value * n);
}

/**
 * Desempate determinístico entre opções equivalentes.
 * Única fonte de variação controlada do sistema.
 */
function desempate(estado, equivalentes) {
  return equivalentes[indicePorRng(estado, equivalentes.length)];
}

/**
 * Confirma que a jogada selecionada existe na lista original e tem estrutura válida.
 * Guarda final obrigatória antes de qualquer retorno.
 */
function validarSaida(jogada, jogadasOrig) {
  if (jogada == null) return null;
  if (jogada.carta == null || jogada.quadrante == null) return null;
  if (jogada.carta.id == null || jogada.quadrante.id == null) return null;

  const encontrada = jogadasOrig.find(j =>
    j != null &&
    j.carta != null &&
    j.quadrante != null &&
    j.carta.id === jogada.carta.id &&
    j.quadrante.id === jogada.quadrante.id
  );

  return encontrada != null ? jogada : null;
}


// =============================================================================
// ETAPA 1 — Completude imediata (lógica do SenhorBot)
// Detecta jogadas que atingem exatamente o limiteMaximo com uma única carta.
// =============================================================================

/**
 * Retorna todas as jogadas que resultam em completude imediata.
 */
function etapa1Completude(filtradas, limiteMaximo) {
  return filtradas.filter(j => ehCompletude(j, limiteMaximo));
}


// =============================================================================
// ETAPA 2 — Escada Alta
// Seleciona a jogada de maior valor final cujo resultado NÃO esteja
// presente como valor atual em nenhum quadrante ativo do tabuleiro.
// Percorre candidatas em ordem decrescente de valor até encontrar a primeira
// que satisfaz a condição. Se nenhuma satisfaz, retorna null.
// =============================================================================

/**
 * Constrói o conjunto de valores atualmente ocupados nos quadrantes ativos.
 * Usado para detectar conflito estrutural na Escada Alta.
 */
function valoresNoTabuleiro(estado) {
  return new Set(
    estado.quadrantes
      .filter(q => q.ativo)
      .map(q => q.valor)
  );
}

/**
 * Executa a Escada Alta sobre as jogadas filtradas.
 *
 * @param {object}   estado
 * @param {object[]} filtradas
 * @returns {object|null} Melhor jogada aceita, ou null se nenhuma passar.
 */
function etapa2EscadaAlta(estado, filtradas) {
  const ocupados = valoresNoTabuleiro(estado);

  // Ordena por valor final decrescente para analisar do maior para o menor.
  // slice() evita mutação do array original.
  const ordenadas = filtradas
    .slice()
    .sort((a, b) => valorFinal(b) - valorFinal(a));

  // Percorre em ordem decrescente, agrupando empates de valor final.
  // Para cada nível de valor, verifica conflito. Se não há conflito,
  // retorna a melhor jogada desse nível (com desempate se necessário).
  let i = 0;
  while (i < ordenadas.length) {
    const vf = valorFinal(ordenadas[i]);

    // Conflito: esse valor final já existe em algum quadrante ativo
    if (ocupados.has(vf)) {
      // Avança além de todas as jogadas com esse mesmo valor
      while (i < ordenadas.length && valorFinal(ordenadas[i]) === vf) i++;
      continue;
    }

    // Sem conflito: coleta todas as jogadas com esse valor final (empates)
    const grupo = [];
    while (i < ordenadas.length && valorFinal(ordenadas[i]) === vf) {
      grupo.push(ordenadas[i]);
      i++;
    }

    return grupo.length === 1 ? grupo[0] : desempate(estado, grupo);
  }

  return null; // Nenhuma jogada passou — fluxo avança para Etapa 3
}


// =============================================================================
// ETAPA 3 — Fallback determinístico
// Seleciona a menor carta disponível e, dentro das jogadas com essa carta,
// o quadrante de menor valor. Sem análise estratégica — garante execução.
// =============================================================================

/**
 * Executa o fallback: menor carta → menor quadrante entre as jogadas filtradas.
 *
 * @param {object}   estado
 * @param {object[]} filtradas
 * @returns {object|null} Jogada selecionada, ou null se filtradas estiver vazia.
 */
function etapa3Fallback(estado, filtradas) {
  if (filtradas.length === 0) return null;

  // Menor valor de carta entre todas as jogadas válidas
  const menorCarta = Math.min(...filtradas.map(j => j.carta.valor));
  const comMenorCarta = filtradas.filter(j => j.carta.valor === menorCarta);

  // Dentro das jogadas com a menor carta, menor valor de quadrante
  const menorQuad = Math.min(...comMenorCarta.map(j => j.quadrante.valor));
  const candidatas = comMenorCarta.filter(j => j.quadrante.valor === menorQuad);

  return candidatas.length === 1 ? candidatas[0] : desempate(estado, candidatas);
}


// =============================================================================
// PONTO DE ENTRADA — escolherJogada
// Orquestra o pipeline sem conter lógica de decisão própria.
// =============================================================================

/**
 * Pipeline de decisão do EscadaBot.
 *
 * Etapa 0: Filtragem defensiva + decisão imediata (0 ou 1 jogada)
 * Etapa 1: Completude imediata (SenhorBot)
 * Etapa 2: Escada Alta (maior valor sem conflito de presença no tabuleiro)
 * Etapa 3: Fallback determinístico (menor carta + menor quadrante)
 *
 * @param {object}   estado  - Estado atual fornecido pela engine (imutável).
 * @param {object[]} jogadas - Lista de jogadas válidas fornecida pela engine.
 * @returns {object|null} Jogada escolhida, ou null se não houver ação possível.
 */
function escolherJogada(estado, jogadas) {

  // ── Etapa 0: Filtragem e decisão determinística ───────────────────────────
  const filtradas = filtrarJogadas(estado, jogadas);

  if (filtradas.length === 0) return null;
  if (filtradas.length === 1) return validarSaida(filtradas[0], jogadas);

  // ── Etapa 1: Completude imediata ──────────────────────────────────────────
  const comp = etapa1Completude(filtradas, estado.limiteMaximo);
  if (comp.length > 0) {
    const escolhida = comp.length === 1 ? comp[0] : desempate(estado, comp);
    return validarSaida(escolhida, jogadas);
  }

  // ── Etapa 2: Escada Alta ──────────────────────────────────────────────────
  const escada = etapa2EscadaAlta(estado, filtradas);
  if (escada != null) {
    return validarSaida(escada, jogadas);
  }

  // ── Etapa 3: Fallback determinístico ──────────────────────────────────────
  const fallback = etapa3Fallback(estado, filtradas);
  return validarSaida(fallback, jogadas);
}


// =============================================================================
// EXPORTAÇÃO
// =============================================================================

module.exports = { escolherJogada };


// =============================================================================
// DEMONSTRAÇÃO (node EscadaBot.js)
// =============================================================================

if (require.main === module) {
  console.log("=== Fill Numbers — EscadaBot ===\n");

  Motor.removerHandlerAudio();

  const seed = Date.now();
  let estado = Motor.criarEstado(seed);
  let turno = 0;

  console.log(`Seed           : ${seed}`);
  console.log(`Limite máximo  : ${estado.limiteMaximo}`);
  console.log(`Cartas iniciais: [${estado.cartas.map(c => c.valor).join(", ")}]`);
  console.log();

  // Rastreia qual etapa tomou cada decisão
  const contagem = { e0: 0, e1: 0, e2: 0, e3: 0 };

  while (!estado.fimDeJogo && turno < 300) {
    turno++;
    const jogadasValidas = Motor.listarJogadasValidas(estado);
    if (jogadasValidas.length === 0) break;

    const filtradas = filtrarJogadas(estado, jogadasValidas);

    // Identifica a etapa que tomará a decisão (apenas para log)
    let etapaLabel;
    if (filtradas.length <= 1) {
      etapaLabel = "E0"; contagem.e0++;
    } else if (etapa1Completude(filtradas, estado.limiteMaximo).length > 0) {
      etapaLabel = "E1"; contagem.e1++;
    } else if (etapa2EscadaAlta(estado, filtradas) != null) {
      etapaLabel = "E2"; contagem.e2++;
    } else {
      etapaLabel = "E3"; contagem.e3++;
    }

    const jogada = escolherJogada(estado, jogadasValidas);
    if (jogada === null) { console.log("Bot retornou null — encerrando."); break; }

    const limAntes = estado.limiteMaximo;
    const ptsAntes = estado.pontuacao;
    estado = Motor.aplicarJogada(estado, jogada.carta.id, jogada.quadrante.id);

    if (estado.limiteMaximo > limAntes) {
      console.log(
        `T${String(turno).padStart(3)} [${etapaLabel}] COMPLETUDE` +
        ` carta=${jogada.carta.valor} quad=${jogada.quadrante.id}` +
        ` +${estado.pontuacao - ptsAntes}pts` +
        ` limite→${estado.limiteMaximo} mult=${estado.multiplicador - 1}→${estado.multiplicador}`
      );
    }
  }

  console.log();
  console.log("─".repeat(52));
  console.log(`Turnos         : ${turno}`);
  console.log(`Pontuação      : ${estado.pontuacao}`);
  console.log(`Limite máximo  : ${estado.limiteMaximo}`);
  console.log(`Fim de jogo    : ${estado.fimDeJogo}`);
  console.log();
  console.log("Decisões por etapa:");
  console.log(`  E0 (única/vazia)     : ${contagem.e0}`);
  console.log(`  E1 (completude)      : ${contagem.e1}`);
  console.log(`  E2 (escada alta)     : ${contagem.e2}`);
  console.log(`  E3 (fallback)        : ${contagem.e3}`);
}
