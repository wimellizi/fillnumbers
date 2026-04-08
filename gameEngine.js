"use strict";

// =============================================================================
// FILL NUMBERS — Motor de Regras
// Fonte de verdade: documento de especificação do projeto
// Sem UI, sem áudio, sem input. Apenas lógica pura, executável em Node.js.
// =============================================================================


// -----------------------------------------------------------------------------
// GERADOR PSEUDOALEATÓRIO (LCG — Linear Congruential Generator)
// Permite reprodução determinística via seed.
//
// CORREÇÃO (RNG contínuo):
//   A versão anterior criava um rng closure a partir de _rngState e depois
//   avançava _rngState apenas 1 passo manualmente — ignorando os N passos
//   consumidos dentro da geração. Isso quebrava a continuidade entre rodadas.
//
//   Solução: o RNG não é mais um closure independente. O estado numérico
//   (_rngState) fica no objeto de jogo e é avançado via lcgStep() a cada uso.
//   Todas as funções que precisam de aleatoriedade recebem e devolvem o
//   rngState atualizado, mantendo continuidade completa e serializável.
// -----------------------------------------------------------------------------

/**
 * Avança um estado LCG em exatamente um passo.
 * @param {number} state - Inteiro sem sinal de 32 bits.
 * @returns {{ next: number, value: number }}
 *   next  → novo estado (deve ser armazenado em _rngState)
 *   value → número em [0, 1)
 */
function lcgStep(state) {
  const next = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return { next, value: next / 0x100000000 };
}

/**
 * Fisher-Yates shuffle que recebe e devolve o rngState explicitamente.
 * @returns {{ array: any[], rngState: number }}
 */
function shuffleComEstado(rngState, array) {
  const a = array.slice();
  let state = rngState;
  for (let i = a.length - 1; i > 0; i--) {
    const { next, value } = lcgStep(state);
    state = next;
    const j = Math.floor(value * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return { array: a, rngState: state };
}


// -----------------------------------------------------------------------------
// ESTADO INICIAL
// -----------------------------------------------------------------------------

/**
 * Cria o estado inicial padrão da partida.
 * @param {number} [seed=Date.now()] - Seed para reprodução determinística.
 * @returns {object} Estado completo do jogo.
 */
function criarEstadoInicial(seed = Date.now()) {
  const seedFinal = seed >>> 0;

  const quadrantes = Array.from({ length: 9 }, (_, i) => ({
    id: i,
    valor: 0,
    ativo: true,
  }));

  // Primeira geração de cartas é sempre fixa: [1, 2, 3] — sem aleatoriedade.
  const cartas = [
    { id: 0, valor: 1, consumida: false },
    { id: 1, valor: 2, consumida: false },
    { id: 2, valor: 3, consumida: false },
  ];

  return {
    limiteMaximo: 3,
    pontuacao: 0,
    multiplicador: 1,
    completudesNaRodada: 0,  // completudes na rodada em curso (para combo)
    cartas,
    quadrantes,
    fimDeJogo: false,
    rodada: 0,
    totalJogadas: 0,
    ultimaJogada: null,
    seedAleatoria: seedFinal, // seed original — imutável, para referência externa
    _rngState: seedFinal,     // estado corrente do RNG (evolui a cada geração)
    _proximoIdCarta: 3,       // CORREÇÃO (IDs únicos): contador global de IDs de cartas;
                              // as 3 primeiras já usaram 0,1,2 → começa em 3.
  };
}


// -----------------------------------------------------------------------------
// FUNÇÕES AUXILIARES DE LEITURA DE ESTADO
// Todas puras — não modificam nada.
// -----------------------------------------------------------------------------

function cartasDisponiveis(estado) {
  return estado.cartas.filter(c => !c.consumida);
}

function quadrantesAtivos(estado) {
  return estado.quadrantes.filter(q => q.ativo);
}

function jogadaEhValida(estado, carta, quadrante) {
  if (carta.consumida) return false;
  if (!quadrante.ativo) return false;
  return quadrante.valor + carta.valor <= estado.limiteMaximo;
}

/**
 * Retorna todas as combinações válidas (carta, quadrante) no estado atual.
 */
function listarJogadasValidas(estado) {
  const jogadas = [];
  for (const carta of cartasDisponiveis(estado)) {
    for (const quad of quadrantesAtivos(estado)) {
      if (jogadaEhValida(estado, carta, quad)) {
        jogadas.push({ carta, quadrante: quad });
      }
    }
  }
  return jogadas;
}

function verificarDerrota(estado) {
  return listarJogadasValidas(estado).length === 0;
}


// -----------------------------------------------------------------------------
// SISTEMA DE GERAÇÃO DE CARTAS
// -----------------------------------------------------------------------------

/**
 * Gera 3 valores distintos dentro de [1, limiteMaximo] usando o rngState.
 * Aplica viés de balanceamento por faixas (baixa / média / alta).
 *
 * @param {number} limiteMaximo
 * @param {number} rngState
 * @returns {{ valores: number[], rngState: number }}
 */
function gerarValoresCartasComEstado(limiteMaximo, rngState) {
  let state = rngState;

  // Proteção para limites muito pequenos (não ocorre no fluxo normal,
  // pois o limite começa em 3 e só cresce, mas garante segurança).
  if (limiteMaximo < 3) {
    const disponiveis = Array.from({ length: limiteMaximo }, (_, i) => i + 1);
    const { array, rngState: s2 } = shuffleComEstado(state, disponiveis);
    return { valores: array.slice(0, limiteMaximo), rngState: s2 };
  }

  // Divisão em 3 faixas para balanceamento
  const f1Max = Math.floor(limiteMaximo / 3);
  const f2Max = Math.floor((2 * limiteMaximo) / 3);

  const faixaBaixa = Array.from({ length: f1Max },              (_, i) => i + 1);
  const faixaMedia = Array.from({ length: f2Max - f1Max },      (_, i) => f1Max + 1 + i);
  const faixaAlta  = Array.from({ length: limiteMaximo - f2Max },(_, i) => f2Max + 1 + i);

  const { array: sb, rngState: s1 } = shuffleComEstado(state, faixaBaixa);
  const { array: sm, rngState: s2 } = shuffleComEstado(s1,    faixaMedia);
  const { array: sa, rngState: s3 } = shuffleComEstado(s2,    faixaAlta);

  const baixo = sb[0];
  const medio = sm[0];
  const alto  = sa[0];

  if (new Set([baixo, medio, alto]).size === 3) {
    const { array: final, rngState: s4 } = shuffleComEstado(s3, [baixo, medio, alto]);
    return { valores: final, rngState: s4 };
  }

  // Fallback: distribuição uniforme sem repetição (RNG continua evoluindo)
  const todos = Array.from({ length: limiteMaximo }, (_, i) => i + 1);
  const { array: embaralhados, rngState: s4 } = shuffleComEstado(s3, todos);
  const resultado = [];
  for (const v of embaralhados) {
    if (!resultado.includes(v)) resultado.push(v);
    if (resultado.length === 3) break;
  }
  return { valores: resultado, rngState: s4 };
}

/**
 * Verifica se um conjunto de valores de cartas permite ao menos uma jogada válida.
 */
function conjuntoPermiteJogada(valoresCartas, quadrantes, limiteMaximo) {
  for (const valor of valoresCartas) {
    for (const quad of quadrantes) {
      if (quad.ativo && quad.valor + valor <= limiteMaximo) {
        return true;
      }
    }
  }
  return false;
}

/**
 * CORREÇÃO (validação pós-geração):
 * Garante que o conjunto gerado respeita: exatamente 3 cartas, valores únicos
 * e dentro do intervalo [1, limiteMaximo]. Lança erro se houver violação —
 * indica bug interno, não condição de derrota.
 */
function validarConjuntoGerado(valores, limiteMaximo) {
  if (valores.length !== 3) {
    throw new Error(`Geração inválida: esperado 3 cartas, obtido ${valores.length}`);
  }
  if (new Set(valores).size !== 3) {
    throw new Error(`Geração inválida: valores repetidos [${valores}]`);
  }
  for (const v of valores) {
    if (!Number.isInteger(v) || v < 1 || v > limiteMaximo) {
      throw new Error(`Geração inválida: valor ${v} fora do intervalo [1, ${limiteMaximo}]`);
    }
  }
}

/**
 * Gera novo conjunto de 3 cartas com validação de jogabilidade.
 * Atualiza o rngState a cada tentativa (inclusive as rejeitadas) para
 * manter continuidade completa do RNG.
 * Retorna null se for impossível gerar conjunto válido (derrota legítima).
 *
 * @param {object} estado - Estado atual (não é modificado aqui).
 * @returns {{ valores: number[], rngState: number }|null}
 */
function gerarNovasCartas(estado) {
  const MAX_TENTATIVAS = 50;
  const ativos = quadrantesAtivos(estado);
  let rngState = estado._rngState;

  for (let tentativa = 0; tentativa < MAX_TENTATIVAS; tentativa++) {
    const { valores, rngState: rngAtualizado } = gerarValoresCartasComEstado(
      estado.limiteMaximo,
      rngState
    );
    // O RNG avança mesmo em tentativas rejeitadas, garantindo variedade.
    rngState = rngAtualizado;

    // Proteção contra bug interno de geração
    try {
      validarConjuntoGerado(valores, estado.limiteMaximo);
    } catch (_e) {
      continue;
    }

    if (conjuntoPermiteJogada(valores, ativos, estado.limiteMaximo)) {
      return { valores, rngState };
    }
  }

  // Esgotadas todas as tentativas → derrota legítima
  return null;
}


// -----------------------------------------------------------------------------
// EVENTOS DE ÁUDIO
// CORREÇÃO (sem global):
//   A versão anterior armazenava eventos em um array global que crescia
//   indefinidamente e não era acessível de forma controlada.
//   Agora emitirEventoAudio apenas invoca o handler registrado (se houver),
//   sem nenhum armazenamento interno. A camada de áudio registra seu callback
//   uma única vez via Motor.registrarHandlerAudio(fn).
// -----------------------------------------------------------------------------

let _handlerAudio = null;

function emitirEventoAudio(nome) {
  if (typeof _handlerAudio === "function") {
    _handlerAudio(nome);
  }
}


// -----------------------------------------------------------------------------
// CLONAGEM DE ESTADO
// -----------------------------------------------------------------------------

/**
 * Clona profundamente o estado (sem dependências externas).
 */
function clonarEstado(estado) {
  return JSON.parse(JSON.stringify(estado));
}


// -----------------------------------------------------------------------------
// APLICAÇÃO DE JOGADA
// -----------------------------------------------------------------------------

/**
 * Aplica uma jogada (carta + quadrante) ao estado.
 *
 * CORREÇÃO (retorno seguro em jogada inválida):
 *   A versão anterior retornava a referência original do estado em jogadas
 *   inválidas. Agora sempre retorna uma cópia, mesmo sem alteração lógica.
 *
 * @param {object} estado
 * @param {number} idCarta     - id da carta a ser jogada
 * @param {number} idQuadrante - id do quadrante alvo
 * @returns {object} Novo estado (cópia segura em qualquer caso)
 */
function aplicarJogada(estado, idCarta, idQuadrante) {
  if (estado.fimDeJogo) {
    throw new Error("Partida encerrada. Não é possível aplicar jogadas.");
  }

  const carta     = estado.cartas.find(c => c.id === idCarta);
  const quadrante = estado.quadrantes.find(q => q.id === idQuadrante);

  if (!carta)     throw new Error(`Carta com id ${idCarta} não encontrada.`);
  if (!quadrante) throw new Error(`Quadrante com id ${idQuadrante} não encontrado.`);

  if (!jogadaEhValida(estado, carta, quadrante)) {
    emitirEventoAudio("invalid_move");
    // Retorna cópia segura — sem alterar o estado lógico.
    return clonarEstado(estado);
  }

  let novo = clonarEstado(estado);
  const novaCarta     = novo.cartas.find(c => c.id === idCarta);
  const novoQuadrante = novo.quadrantes.find(q => q.id === idQuadrante);

  const valorAntes = novoQuadrante.valor;
  const soma = novoQuadrante.valor + novaCarta.valor;

  novo.ultimaJogada = {
    idCarta,
    valorCarta: novaCarta.valor,
    idQuadrante,
    valorAntes,
    valorDepois: soma === novo.limiteMaximo ? 0 : soma,
  };

  novo.totalJogadas += 1;
  novaCarta.consumida = true;
  emitirEventoAudio("card_applied");

  if (soma === novo.limiteMaximo) {
    // Evento de completude — atômico, nesta ordem obrigatória:
    // 1. pontuação  2. reset do quadrante  3. incremento do limite
    novo.completudesNaRodada += 1;
    novo.pontuacao += 100 * novo.multiplicador;
    novo.multiplicador += 1;
    novoQuadrante.valor = 0;
    novo.limiteMaximo += 1;

    emitirEventoAudio("quadrant_completed");
    emitirEventoAudio("limit_increased");
  } else {
    novoQuadrante.valor = soma;
  }

  const restantes = novo.cartas.filter(c => !c.consumida);
  if (restantes.length === 0) {
    novo = _iniciarNovaRodada(novo);
  } else {
    if (verificarDerrota(novo)) {
      novo.fimDeJogo = true;
      emitirEventoAudio("game_over");
    }
  }

  return novo;
}


// -----------------------------------------------------------------------------
// NOVA RODADA (interna)
// -----------------------------------------------------------------------------

/**
 * Inicia nova rodada: reseta multiplicador se necessário, gera novas cartas,
 * atualiza _rngState e _proximoIdCarta, e verifica derrota.
 *
 * CORREÇÃO (RNG contínuo): _rngState é atualizado com o valor devolvido por
 * gerarNovasCartas, refletindo exatamente todos os passos consumidos.
 *
 * CORREÇÃO (IDs únicos): usa e incrementa _proximoIdCarta do estado.
 *
 * Prefixo _ sinaliza uso interno. Não deve ser chamada diretamente de fora
 * pois pularia a atualização de _rngState e _proximoIdCarta.
 */
function _iniciarNovaRodada(estado) {
  const novo = clonarEstado(estado);

  if (novo.completudesNaRodada === 0) {
    novo.multiplicador = 1;
  }
  novo.completudesNaRodada = 0;
  novo.rodada += 1;

  const resultado = gerarNovasCartas(novo);

  if (resultado === null) {
    novo.fimDeJogo = true;
    emitirEventoAudio("game_over");
    return novo;
  }

  const { valores, rngState } = resultado;

  // Atualiza _rngState com todos os passos consumidos na geração.
  novo._rngState = rngState;

  // Atribui IDs únicos e crescentes a cada nova carta gerada.
  novo.cartas = valores.map((v, i) => ({
    id: novo._proximoIdCarta + i,
    valor: v,
    consumida: false,
  }));
  novo._proximoIdCarta += 3;

  emitirEventoAudio("new_cards_generated");

  if (verificarDerrota(novo)) {
    novo.fimDeJogo = true;
    emitirEventoAudio("game_over");
  }

  return novo;
}


// -----------------------------------------------------------------------------
// INVARIANTES — Validação de consistência do estado
// -----------------------------------------------------------------------------

function validarInvariantes(estado) {
  if (estado.limiteMaximo < 1) {
    throw new Error(`Invariante violada: limiteMaximo (${estado.limiteMaximo}) < 1`);
  }
  for (const q of estado.quadrantes) {
    if (q.valor < 0) {
      throw new Error(`Invariante violada: quadrante ${q.id} com valor negativo (${q.valor})`);
    }
    if (q.valor > estado.limiteMaximo) {
      throw new Error(`Invariante violada: quadrante ${q.id} valor (${q.valor}) > limiteMaximo (${estado.limiteMaximo})`);
    }
  }
  const cartasAtivas = estado.cartas.filter(c => !c.consumida);
  if (cartasAtivas.length > 3) {
    throw new Error(`Invariante violada: mais de 3 cartas disponíveis (${cartasAtivas.length})`);
  }
  for (const c of estado.cartas) {
    if (!Number.isInteger(c.valor) || c.valor <= 0) {
      throw new Error(`Invariante violada: carta ${c.id} com valor inválido (${c.valor})`);
    }
  }
  if (estado.pontuacao < 0) {
    throw new Error(`Invariante violada: pontuação negativa (${estado.pontuacao})`);
  }
  if (!Number.isInteger(estado._proximoIdCarta) || estado._proximoIdCarta < 3) {
    throw new Error(`Invariante violada: _proximoIdCarta inválido (${estado._proximoIdCarta})`);
  }
}


// -----------------------------------------------------------------------------
// API PÚBLICA DO MOTOR
// -----------------------------------------------------------------------------

const Motor = {
  /** Cria estado inicial. Seed opcional para reprodução determinística. */
  criarEstado: criarEstadoInicial,

  /** Aplica uma jogada e retorna o novo estado (sempre uma cópia segura). */
  aplicarJogada,

  /** Retorna lista de todas as jogadas válidas no estado atual. */
  listarJogadasValidas,

  /** Verifica se o estado atual é de derrota. */
  verificarDerrota,

  /** Valida todas as invariantes do estado. Lança erro se inconsistente. */
  validarInvariantes,

  /** Clona o estado de forma segura. */
  clonarEstado,

  /**
   * Registra um handler para eventos de áudio.
   * Motor.registrarHandlerAudio(nome => { ... })
   */
  registrarHandlerAudio(fn) {
    if (typeof fn !== "function") throw new Error("Handler deve ser uma função.");
    _handlerAudio = fn;
  },

  /** Remove o handler de áudio registrado. */
  removerHandlerAudio() {
    _handlerAudio = null;
  },

  /**
   * Funções internas expostas apenas para testes unitários.
   *
   * CORREÇÃO (_interno restrito):
   *   _iniciarNovaRodada foi REMOVIDA desta exposição. Chamá-la diretamente
   *   externamente pularia a atualização de _rngState e _proximoIdCarta,
   *   gerando estado inconsistente. Testes de nova rodada devem fazê-lo
   *   consumindo as 3 cartas via aplicarJogada.
   */
  _interno: {
    lcgStep,
    shuffleComEstado,
    gerarValoresCartasComEstado,
    gerarNovasCartas,
    conjuntoPermiteJogada,
    validarConjuntoGerado,
    jogadaEhValida,
    cartasDisponiveis,
    quadrantesAtivos,
  },
};


// -----------------------------------------------------------------------------
// EXPORTAÇÃO
// -----------------------------------------------------------------------------

if (typeof module !== "undefined" && module.exports) {
  module.exports = Motor;
}


// -----------------------------------------------------------------------------
// DEMONSTRAÇÃO MÍNIMA (node gameEngine.js)
// -----------------------------------------------------------------------------

if (require.main === module) {
  console.log("=== Fill Numbers — Motor de Regras ===\n");

  const eventosAudio = [];
  Motor.registrarHandlerAudio(nome => eventosAudio.push(nome));

  let estado = Motor.criarEstado(42);
  Motor.validarInvariantes(estado);

  console.log("Estado inicial:");
  console.log(`  Limite máximo     : ${estado.limiteMaximo}`);
  console.log(`  Cartas            : ${estado.cartas.map(c => `[id:${c.id} v:${c.valor}]`).join(", ")}`);
  console.log(`  Pontuação         : ${estado.pontuacao}`);
  console.log(`  Multiplicador     : ${estado.multiplicador}`);
  console.log(`  _rngState inicial : ${estado._rngState}`);
  console.log(`  _proximoIdCarta   : ${estado._proximoIdCarta}`);
  console.log();

  // Jogada 1: carta id:0 (valor 1) → quadrante 0 → resultado 1
  estado = Motor.aplicarJogada(estado, 0, 0);
  Motor.validarInvariantes(estado);
  console.log(`Jogada 1 — carta 1 no quadrante 0 → valor: ${estado.quadrantes[0].valor}`);

  // Jogada 2: carta id:1 (valor 2) → quadrante 0 → 1+2=3 == limite → completude
  estado = Motor.aplicarJogada(estado, 1, 0);
  Motor.validarInvariantes(estado);
  console.log(`Jogada 2 — carta 2 no quadrante 0 → completude!`);
  console.log(`  Quadrante resetado : ${estado.quadrantes[0].valor}`);
  console.log(`  Novo limite máximo : ${estado.limiteMaximo}`);
  console.log(`  Pontuação          : ${estado.pontuacao}`);
  console.log(`  Multiplicador      : ${estado.multiplicador}`);

  // Jogada 3: carta id:2 (valor 3) → quadrante 1 → 0+3=3 < 4 → válida, fim de rodada
  estado = Motor.aplicarJogada(estado, 2, 1);
  Motor.validarInvariantes(estado);
  console.log(`Jogada 3 — carta 3 no quadrante 1 → valor: ${estado.quadrantes[1].valor}`);
  console.log(`  Rodada encerrada.`);
  console.log(`  Novas cartas       : ${estado.cartas.map(c => `[id:${c.id} v:${c.valor}]`).join(", ")}`);
  console.log(`  _rngState pós-ger  : ${estado._rngState}`);
  console.log(`  _proximoIdCarta    : ${estado._proximoIdCarta}`);

  console.log();
  console.log(`Jogadas válidas     : ${Motor.listarJogadasValidas(estado).length}`);
  console.log(`Fim de jogo         : ${estado.fimDeJogo}`);
  console.log(`Total de jogadas    : ${estado.totalJogadas}`);
  console.log(`Eventos de áudio    : ${eventosAudio.join(", ")}`);

  // Verifica que os IDs das novas cartas não reutilizam 0, 1, 2
  const idsNovos = estado.cartas.map(c => c.id);
  const idsUnicos = idsNovos.every(id => id >= 3);
  console.log(`IDs das novas cartas: ${idsNovos.join(", ")} (esperado ≥ 3) → ${idsUnicos ? "✓" : "✗"}`);

  // Verifica determinismo: mesma seed deve produzir mesmo resultado
  Motor.removerHandlerAudio();
  let e1 = Motor.criarEstado(999);
  let e2 = Motor.criarEstado(999);
  e1 = Motor.aplicarJogada(e1, 0, 0);
  e1 = Motor.aplicarJogada(e1, 1, 0);
  e1 = Motor.aplicarJogada(e1, 2, 1);
  e2 = Motor.aplicarJogada(e2, 0, 0);
  e2 = Motor.aplicarJogada(e2, 1, 0);
  e2 = Motor.aplicarJogada(e2, 2, 1);
  const cartasIguais = JSON.stringify(e1.cartas) === JSON.stringify(e2.cartas);
  const rngIgual = e1._rngState === e2._rngState;
  console.log(`\nDeterminismo (seed 999):`);
  console.log(`  Cartas idênticas : ${cartasIguais ? "✓" : "✗"}`);
  console.log(`  _rngState igual  : ${rngIgual ? "✓" : "✗"}`);

  console.log("\nMotor funcionando corretamente.");
}
