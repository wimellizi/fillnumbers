"use strict";

// =============================================================================
// FILL NUMBERS — Bot de Simulação
// Módulo independente. Não altera, estende nem recria qualquer parte da engine.
// Interface: escolherJogada(estado, jogadas) → jogada | null
// =============================================================================

const Motor = require("./gameEngine.js");
const { lcgStep } = Motor._interno;


// =============================================================================
// ETAPA 3 — Filtragem defensiva de jogadas
// A lista já foi validada pela engine. Esta filtragem é camada de segurança.
// =============================================================================

/**
 * Remove jogadas com estrutura corrompida, referências nulas ou campos ausentes.
 * Não revalida regras do jogo — confia que a engine já fez isso.
 *
 * @param {object}   estado
 * @param {object[]} jogadas - Lista bruta fornecida pela engine.
 * @returns {object[]} Lista saneada.
 */
function filtrarJogadas(estado, jogadas) {
  if (!Array.isArray(jogadas)) return [];

  // Indexa cartas e quadrantes do estado para lookup O(1)
  const cartasPorId    = new Map(estado.cartas.map(c => [c.id, c]));
  const quadrantesPorId = new Map(estado.quadrantes.map(q => [q.id, q]));

  return jogadas.filter(j => {
    // Estrutura mínima obrigatória
    if (j == null || typeof j !== "object")            return false;
    if (j.carta == null || typeof j.carta !== "object") return false;
    if (j.quadrante == null || typeof j.quadrante !== "object") return false;

    // Campos essenciais existem e não são nulos/undefined
    if (j.carta.id == null || j.carta.valor == null)   return false;
    if (j.quadrante.id == null)                        return false;

    // Referências existem no estado atual
    if (!cartasPorId.has(j.carta.id))                  return false;
    if (!quadrantesPorId.has(j.quadrante.id))          return false;

    return true;
  });
}


// =============================================================================
// UTILITÁRIOS INTERNOS
// =============================================================================

/**
 * Calcula o valor final de um quadrante após a aplicação de uma jogada.
 * Não usa a engine — apenas aritmética local sobre os dados já presentes
 * na jogada (estrutura fornecida pela engine).
 */
function valorFinal(jogada) {
  return jogada.quadrante.valor + jogada.carta.valor;
}

/**
 * Verifica se uma jogada resulta em completude imediata (1 carta).
 */
function ehCompletude(jogada, limiteMaximo) {
  return valorFinal(jogada) === limiteMaximo;
}

/**
 * Usa o RNG da engine de forma read-only para selecionar um índice em [0, N-1].
 * O _rngState do estado não é modificado — lcgStep é uma função pura.
 * Determinístico: dado o mesmo estado, sempre retorna o mesmo índice.
 *
 * @param {object} estado
 * @param {number} n - Tamanho do conjunto de opções.
 * @returns {number} Índice selecionado.
 */
function indicePorRng(estado, n) {
  const { value } = lcgStep(estado._rngState);
  return Math.floor(value * n);
}


// =============================================================================
// ETAPA 5.1 — Completude com 1 carta
// =============================================================================

/**
 * Retorna todas as jogadas que completam um quadrante imediatamente.
 */
function completudesCom1Carta(jogadas, limiteMaximo) {
  return jogadas.filter(j => ehCompletude(j, limiteMaximo));
}


// =============================================================================
// ETAPA 5.2 — Completude com 2 cartas
// Simula cada jogada válida e verifica se alguma jogada restante completa
// o mesmo quadrante no estado resultante.
// Retorna a PRIMEIRA jogada da sequência (a que o bot deve jogar agora).
// =============================================================================

/**
 * @param {object}   estado
 * @param {object[]} jogadas - Já filtradas.
 * @returns {object[]} Primeiras jogadas de sequências que completam em 2.
 */
function primeirasDe2Cartas(estado, jogadas) {
  const candidatas = [];

  for (const j1 of jogadas) {
    // Simula a aplicação de j1 usando a engine (read-only sobre clone interno)
    const estadoApos = Motor.aplicarJogada(estado, j1.carta.id, j1.quadrante.id);

    // Obtém jogadas válidas no estado simulado
    const jogadas2 = Motor.listarJogadasValidas(estadoApos);

    // Verifica se alguma jogada nesse estado completa algum quadrante
    const temCompletude = jogadas2.some(j2 =>
      ehCompletude(j2, estadoApos.limiteMaximo)
    );

    if (temCompletude) {
      candidatas.push(j1);
    }
  }

  return candidatas;
}


// =============================================================================
// ETAPA 5.3 — Completude com 3 cartas
// Simula dois níveis de profundidade: j1 → estado1 → j2 → estado2 → completude.
// Retorna a PRIMEIRA jogada da sequência.
// =============================================================================

/**
 * @param {object}   estado
 * @param {object[]} jogadas - Já filtradas.
 * @returns {object[]} Primeiras jogadas de sequências que completam em 3.
 */
function primeirasDe3Cartas(estado, jogadas) {
  const candidatas = [];

  for (const j1 of jogadas) {
    const estado1 = Motor.aplicarJogada(estado, j1.carta.id, j1.quadrante.id);
    if (estado1.fimDeJogo) continue;

    const jogadas2 = Motor.listarJogadasValidas(estado1);

    let encontrou = false;
    for (const j2 of jogadas2) {
      const estado2 = Motor.aplicarJogada(estado1, j2.carta.id, j2.quadrante.id);
      if (estado2.fimDeJogo) continue;

      const jogadas3 = Motor.listarJogadasValidas(estado2);
      if (jogadas3.some(j3 => ehCompletude(j3, estado2.limiteMaximo))) {
        encontrou = true;
        break;
      }
    }

    if (encontrou) {
      candidatas.push(j1);
    }
  }

  return candidatas;
}


// =============================================================================
// ETAPA 6 — Heurística de aproximação
// Maximiza o valor final do quadrante de forma segura (sem ultrapassar limite).
// =============================================================================

/**
 * Retorna as jogadas com maior valor final possível dentre as válidas.
 * Jogadas que ultrapassam o limite já foram excluídas pela engine.
 *
 * @param {object[]} jogadas
 * @returns {object[]} Melhores jogadas segundo a heurística.
 */
function melhoresPorAproximacao(jogadas) {
  if (jogadas.length === 0) return [];

  let melhorValor = -Infinity;
  for (const j of jogadas) {
    const vf = valorFinal(j);
    if (vf > melhorValor) melhorValor = vf;
  }

  return jogadas.filter(j => valorFinal(j) === melhorValor);
}


// =============================================================================
// ETAPA 7 — Desempate via RNG da engine
// =============================================================================

/**
 * Seleciona uma jogada dentre equivalentes usando o RNG da engine.
 * Read-only: não modifica estado._rngState.
 *
 * @param {object}   estado
 * @param {object[]} equivalentes - Todas com resultado idêntico.
 * @returns {object} Jogada selecionada.
 */
function desempate(estado, equivalentes) {
  const idx = indicePorRng(estado, equivalentes.length);
  return equivalentes[idx];
}


// =============================================================================
// ETAPA 8 — Validação final
// =============================================================================

/**
 * Confirma que a jogada selecionada existe na lista original e tem estrutura válida.
 *
 * @param {object}   jogada       - Candidata a retornar.
 * @param {object[]} jogadasOrig  - Lista original fornecida pela engine.
 * @returns {object|null} A jogada validada, ou null em caso de inconsistência.
 */
function validarSaida(jogada, jogadasOrig) {
  if (jogada == null) return null;

  // Campos essenciais
  if (jogada.carta == null || jogada.quadrante == null) return null;
  if (jogada.carta.id == null || jogada.quadrante.id == null) return null;

  // Deve estar na lista original (referência ou equivalência estrutural).
  // Guarda contra entradas nulas que possam existir na lista original bruta.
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
// PONTO DE ENTRADA — escolherJogada
// =============================================================================

/**
 * Seleciona uma jogada para o bot executar.
 *
 * Fluxo (etapas 3 → 4 → 5 → 6 → 7 → 8):
 *   3. Filtra defensivamente a lista de jogadas
 *   4. Casos de decisão imediata (lista vazia ou única)
 *   5. Busca de completude (1, 2, 3 cartas — em ordem)
 *   6. Heurística de aproximação (sem completude disponível)
 *   7. Desempate por RNG da engine (empates após 5 ou 6)
 *   8. Validação final obrigatória antes de retornar
 *
 * @param {object}   estado  - Estado atual fornecido pela engine (imutável).
 * @param {object[]} jogadas - Lista de jogadas válidas fornecida pela engine.
 * @returns {object|null} Jogada escolhida, ou null se não houver ação possível.
 */
function escolherJogada(estado, jogadas) {

  // ------------------------------------------------------------------
  // ETAPA 3 — Filtragem defensiva
  // ------------------------------------------------------------------
  const filtradas = filtrarJogadas(estado, jogadas);

  if (filtradas.length === 0) return null; // Etapa 3: sem jogadas → null imediato

  // ------------------------------------------------------------------
  // ETAPA 4 — Casos de decisão imediata
  // ------------------------------------------------------------------
  if (filtradas.length === 1) {
    // Única jogada disponível: retorna sem análise adicional
    return validarSaida(filtradas[0], jogadas);
  }

  // ------------------------------------------------------------------
  // ETAPA 5.1 — Completude com 1 carta (prioridade máxima)
  // ------------------------------------------------------------------
  const comp1 = completudesCom1Carta(filtradas, estado.limiteMaximo);
  if (comp1.length > 0) {
    const escolhida = comp1.length === 1
      ? comp1[0]
      : desempate(estado, comp1); // Etapa 7 se múltiplas equivalentes
    return validarSaida(escolhida, jogadas);
  }

  // ------------------------------------------------------------------
  // ETAPA 5.2 — Completude com 2 cartas
  // ------------------------------------------------------------------
  const comp2 = primeirasDe2Cartas(estado, filtradas);
  if (comp2.length > 0) {
    const escolhida = comp2.length === 1
      ? comp2[0]
      : desempate(estado, comp2);
    return validarSaida(escolhida, jogadas);
  }

  // ------------------------------------------------------------------
  // ETAPA 5.3 — Completude com 3 cartas
  // ------------------------------------------------------------------
  const comp3 = primeirasDe3Cartas(estado, filtradas);
  if (comp3.length > 0) {
    const escolhida = comp3.length === 1
      ? comp3[0]
      : desempate(estado, comp3);
    return validarSaida(escolhida, jogadas);
  }

  // ------------------------------------------------------------------
  // ETAPA 6 — Heurística de aproximação
  // ------------------------------------------------------------------
  const melhores = melhoresPorAproximacao(filtradas);

  if (melhores.length === 0) {
    // Nenhuma jogada passou pela heurística — fallback seguro
    return null;
  }

  // ------------------------------------------------------------------
  // ETAPA 7 — Desempate (se necessário após etapa 6)
  // ------------------------------------------------------------------
  const escolhida = melhores.length === 1
    ? melhores[0]
    : desempate(estado, melhores);

  // ------------------------------------------------------------------
  // ETAPA 8 — Validação final
  // ------------------------------------------------------------------
  return validarSaida(escolhida, jogadas);
}


// =============================================================================
// EXPORTAÇÃO
// =============================================================================

module.exports = { escolherJogada };


// =============================================================================
// DEMONSTRAÇÃO MÍNIMA (node bot.js)
// =============================================================================

if (require.main === module) {
  console.log("=== Fill Numbers — Bot de Simulação ===\n");

  Motor.removerHandlerAudio();

  let estado = Motor.criarEstado();
  let turno  = 0;
  let jogadasRealizadas = 0;

  console.log("Estado inicial:");
  console.log(`  Limite máximo : ${estado.limiteMaximo}`);
  console.log(`  Cartas        : [${estado.cartas.map(c => c.valor).join(", ")}]`);
  console.log();

  while (!estado.fimDeJogo && turno < 200) {
    turno++;
    const jogadasValidas = Motor.listarJogadasValidas(estado);

    if (jogadasValidas.length === 0) break;

    const jogada = escolherJogada(estado, jogadasValidas);

    if (jogada === null) {
      console.log(`Turno ${turno}: bot retornou null — encerrando.`);
      break;
    }

    const anteriorLimite = estado.limiteMaximo;
    const anteriorPontos = estado.pontuacao;
    estado = Motor.aplicarJogada(estado, jogada.carta.id, jogada.quadrante.id);
    jogadasRealizadas++;

    const completude = estado.limiteMaximo > anteriorLimite;
    const pontos     = estado.pontuacao - anteriorPontos;

    if (completude) {
      console.log(
        `Turno ${String(turno).padStart(3)} │ COMPLETUDE │ carta=${jogada.carta.valor}` +
        ` quad=${jogada.quadrante.id} │ +${pontos}pts │ limite→${estado.limiteMaximo}` +
        ` mult=${estado.multiplicador - 1}→${estado.multiplicador}`
      );
    }
  }

  console.log();
  console.log("─".repeat(50));
  console.log(`Partida encerrada após ${turno} turnos`);
  console.log(`  Jogadas realizadas : ${jogadasRealizadas}`);
  console.log(`  Pontuação final    : ${estado.pontuacao}`);
  console.log(`  Limite máximo      : ${estado.limiteMaximo}`);
  console.log(`  Multiplicador      : ${estado.multiplicador}`);
  console.log(`  Fim de jogo        : ${estado.fimDeJogo}`);
}
