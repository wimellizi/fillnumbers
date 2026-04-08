"use strict";

// =============================================================================
// FILL NUMBERS — Testes Unitários
// Executar: node motor.test.js
// Sem dependências externas. Usa apenas assert nativo do Node.js.
// =============================================================================

const assert = require("assert");
const Motor  = require("./gameEngine.js");

// -----------------------------------------------------------------------------
// INFRAESTRUTURA DE TESTES
// -----------------------------------------------------------------------------

let _passaram = 0;
let _falharam = 0;

function suite(nome) {
  console.log(`\n── ${nome}`);
}

function teste(descricao, fn) {
  try {
    Motor.removerHandlerAudio(); // garante que nenhum handler vaze entre testes
    fn();
    console.log(`   ✓  ${descricao}`);
    _passaram++;
  } catch (err) {
    console.log(`   ✗  ${descricao}`);
    console.log(`      REGRA VIOLADA: ${err.message}`);
    _falharam++;
  }
}

// -----------------------------------------------------------------------------
// HELPERS
// -----------------------------------------------------------------------------

/**
 * Constrói estado onde nenhuma jogada é possível.
 * limite=3, todos os quadrantes com valor=2, cartas com valor=2.
 * 2 + 2 = 4 > 3 → nenhuma combinação carta/quadrante é válida.
 * Nota: valores de carta repetidos são permitidos em estados injetados
 * manualmente (os testes de bloqueio não usam o gerador de cartas).
 */
function estadoBloqueado() {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.limiteMaximo = 3;
  e.quadrantes.forEach(q => { q.valor = 2; });
  e.cartas = [
    { id: 0, valor: 2, consumida: false },
    { id: 1, valor: 2, consumida: false },
    { id: 2, valor: 2, consumida: false },
  ];
  return e;
}

/**
 * Constrói estado que fica bloqueado após uma única jogada válida.
 * limite=5, quad 0 valor=3 (pode receber carta v:1 → 3+1=4 < 5 → válida),
 * todos os outros quads com valor=4 (4+qualquer≥1 > 4, mas 4+1=5=limite → válida!).
 * Para garantir bloqueio após jogar no quad 0:
 * Usamos limite=4, quad 0 valor=2 (recebe carta v:2 → 2+2=4=limite → completude,
 * limite vira 5), restam cartas v:1 e v:3; todos outros quads com valor=4 → 4+1=5=limite
 * → ainda válido. Não serve.
 *
 * Abordagem direta: limite=3, quad 0 valor=1, demais valor=2.
 * Carta v:2: 1+2=3=limite → completude (quad reset, limite→4). Após completude,
 * restam cartas v:2 e v:2. Todos quads: valor=2, 2+2=4=limite(4) → válida.
 * Não bloqueia.
 *
 * Abordagem mais simples para teste de fimDeJogo:
 * Injetamos estado já em derrota (fimDeJogo=false mas verificarDerrota=true),
 * e aplicamos uma jogada inválida. O motor deve detectar a derrota na verificação.
 * Mas aplicarJogada em estado com jogada inválida retorna cópia sem alterar fimDeJogo.
 *
 * Então usamos o estado onde a ÚNICA jogada válida é aplicar carta v:1 em quad 0
 * (valor=3, limite=5: 3+1=4<5), e após isso todos quads ficam com valor≥4 e
 * cartas restantes têm valor≥2: 4+2=6>5. → bloqueio.
 */
function estadoQueBloqueiaNaProximaJogada() {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.limiteMaximo = 5;
  // quad 0: valor=3 → com carta v:1 fica 4 (< 5, válida)
  // demais quads: valor=4 → com carta v:1: 4+1=5=limite → completude (não queremos)
  // Para evitar completude nos outros quads, tornamos-os inativos
  e.quadrantes.forEach((q, i) => {
    if (i === 0) { q.valor = 3; q.ativo = true; }
    else         { q.valor = 0; q.ativo = false; }
  });
  // Cartas: v:1 (única válida em quad 0: 3+1=4<5), v:2 e v:3 (bloqueadas: 3+2=5=limite→ok,
  // mas queremos bloquear após a jogada)
  // Repensar: após jogar v:1 no quad 0, quad 0 fica com valor=4.
  // Cartas restantes: v:2 e v:3. Único quad ativo: quad 0 com valor 4.
  // 4+2=6>5 → inválida. 4+3=7>5 → inválida. BLOQUEADO. ✓
  e.cartas = [
    { id: 0, valor: 1, consumida: false },
    { id: 1, valor: 2, consumida: false },
    { id: 2, valor: 3, consumida: false },
  ];
  return e;
}


// =============================================================================
// 1. JOGADAS VÁLIDAS
// =============================================================================

suite("1. Aplicação de jogada válida");

teste("quadrante recebe valor da carta somado ao valor atual", () => {
  const e0 = Motor.criarEstado(1);
  // carta id:0 valor:1, quadrante 0 valor:0 → 0+1=1 < 3
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  assert.strictEqual(e1.quadrantes[0].valor, 1,
    `Esperado valor 1, obtido ${e1.quadrantes[0].valor}`);
});

teste("carta é marcada como consumida após jogada válida", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  const carta = e1.cartas.find(c => c.id === 0);
  assert.ok(carta.consumida, "Carta deveria estar consumida após jogada válida");
});

teste("totalJogadas incrementa em 1 por jogada válida", () => {
  const e0 = Motor.criarEstado(1);
  assert.strictEqual(e0.totalJogadas, 0);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  assert.strictEqual(e1.totalJogadas, 1);
  const e2 = Motor.aplicarJogada(e1, 1, 1);
  assert.strictEqual(e2.totalJogadas, 2);
});

teste("ultimaJogada registra idCarta, valorCarta, idQuadrante, valorAntes, valorDepois", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0); // carta valor:1, quad 0 valor:0
  const uj = e1.ultimaJogada;
  assert.ok(uj !== null, "ultimaJogada não deve ser null após jogada válida");
  assert.strictEqual(uj.idCarta,     0);
  assert.strictEqual(uj.valorCarta,  1);
  assert.strictEqual(uj.idQuadrante, 0);
  assert.strictEqual(uj.valorAntes,  0);
  assert.strictEqual(uj.valorDepois, 1);
});

teste("ultimaJogada.valorDepois é 0 quando ocorre completude", () => {
  // carta id:2 valor:3, quadrante 0 valor:0, limite:3 → completude
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 2, 0);
  assert.strictEqual(e1.ultimaJogada.valorDepois, 0,
    "valorDepois deve ser 0 quando há completude");
});

teste("pontuação não muda em jogada válida sem completude", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0); // 0+1=1 < 3
  assert.strictEqual(e1.pontuacao, 0);
});

teste("multiplicador não muda em jogada sem completude", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  assert.strictEqual(e1.multiplicador, 1);
});

teste("limiteMaximo não muda em jogada sem completude", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  assert.strictEqual(e1.limiteMaximo, 3);
});


// =============================================================================
// 2. JOGADAS INVÁLIDAS
// =============================================================================

suite("2. Aplicação de jogada inválida (overflow)");

teste("jogada inválida não altera o valor do quadrante", () => {
  // carta id:2 valor:3, quadrante 0 valor:1, limite:3 → 1+3=4 > 3
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0); // quad 0 → valor 1
  const e2 = Motor.aplicarJogada(e1, 2, 0); // 1+3=4 > 3 → inválida
  assert.strictEqual(e2.quadrantes[0].valor, 1,
    "Valor do quadrante não deve mudar após jogada inválida");
});

teste("jogada inválida não consome a carta", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0); // quad 0 → valor 1
  const e2 = Motor.aplicarJogada(e1, 2, 0); // 1+3=4 > 3 → inválida
  const carta = e2.cartas.find(c => c.id === 2);
  assert.ok(!carta.consumida, "Carta não deve ser consumida em jogada inválida");
});

teste("jogada inválida não incrementa totalJogadas", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  const totalAntes = e1.totalJogadas;
  const e2 = Motor.aplicarJogada(e1, 2, 0); // inválida
  assert.strictEqual(e2.totalJogadas, totalAntes,
    "totalJogadas não deve ser incrementado em jogada inválida");
});

teste("jogada inválida não altera pontuação", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  const e2 = Motor.aplicarJogada(e1, 2, 0); // inválida
  assert.strictEqual(e2.pontuacao, 0);
});

teste("lança erro ao tentar jogar com id de carta inexistente", () => {
  const e0 = Motor.criarEstado(1);
  assert.throws(
    () => Motor.aplicarJogada(e0, 999, 0),
    /Carta com id 999 não encontrada/,
    "Deveria lançar erro para carta inexistente"
  );
});

teste("lança erro ao tentar jogar com id de quadrante inexistente", () => {
  const e0 = Motor.criarEstado(1);
  assert.throws(
    () => Motor.aplicarJogada(e0, 0, 99),
    /Quadrante com id 99 não encontrado/,
    "Deveria lançar erro para quadrante inexistente"
  );
});

teste("lança erro ao tentar jogar após fimDeJogo", () => {
  const e0 = Motor.clonarEstado(Motor.criarEstado(1));
  e0.fimDeJogo = true;
  assert.throws(
    () => Motor.aplicarJogada(e0, 0, 0),
    /Partida encerrada/,
    "Deveria lançar erro ao jogar com fimDeJogo = true"
  );
});

teste("carta já consumida não pode ser jogada (tratada como inválida)", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0); // consome carta id:0
  const totalAntes = e1.totalJogadas;
  const e2 = Motor.aplicarJogada(e1, 0, 1); // tenta reusar carta id:0
  assert.strictEqual(e2.totalJogadas, totalAntes,
    "Carta já consumida não deve contar como jogada válida");
});


// =============================================================================
// 3. IMUTABILIDADE
// =============================================================================

suite("3. Imutabilidade — aplicarJogada sempre retorna novo objeto");

teste("retorna referência diferente do estado original em jogada válida", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  assert.notStrictEqual(e0, e1, "Deve retornar novo objeto, não a mesma referência");
});

teste("retorna referência diferente em jogada inválida", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  const e2 = Motor.aplicarJogada(e1, 2, 0); // inválida
  assert.notStrictEqual(e1, e2, "Deve retornar novo objeto mesmo em jogada inválida");
});

teste("estado original não é mutado por jogada válida", () => {
  const e0 = Motor.criarEstado(1);
  const quadValorAntes = e0.quadrantes[0].valor;
  Motor.aplicarJogada(e0, 0, 0);
  assert.strictEqual(e0.quadrantes[0].valor, quadValorAntes,
    "Estado original não deve ser alterado por aplicarJogada");
});

teste("estado original não é mutado por jogada inválida", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  const quadValorAntes = e1.quadrantes[0].valor;
  Motor.aplicarJogada(e1, 2, 0); // inválida
  assert.strictEqual(e1.quadrantes[0].valor, quadValorAntes,
    "Estado original não deve ser alterado por jogada inválida");
});

teste("clonarEstado retorna objeto sem referência compartilhada", () => {
  const e0 = Motor.criarEstado(1);
  const clone = Motor.clonarEstado(e0);
  clone.quadrantes[0].valor = 99;
  assert.strictEqual(e0.quadrantes[0].valor, 0,
    "Alterar clone não deve afetar o original");
});


// =============================================================================
// 4. COMPLETUDE DE QUADRANTE
// =============================================================================

suite("4. Completude de quadrante (soma == limiteMaximo)");

teste("quadrante é resetado para 0 na completude", () => {
  // carta id:2 valor:3, quad 0 valor:0, limite:3 → completude
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 2, 0);
  assert.strictEqual(e1.quadrantes[0].valor, 0,
    "Quadrante deve ser 0 após completude");
});

teste("pontuação aumenta em 100 × multiplicador na primeira completude", () => {
  const e0 = Motor.criarEstado(1); // multiplicador = 1
  const e1 = Motor.aplicarJogada(e0, 2, 0); // completude: +100*1
  assert.strictEqual(e1.pontuacao, 100);
});

teste("multiplicador incrementa em 1 na completude", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 2, 0);
  assert.strictEqual(e1.multiplicador, 2);
});

teste("limiteMaximo incrementa em 1 na completude", () => {
  const e0 = Motor.criarEstado(1); // limite = 3
  const e1 = Motor.aplicarJogada(e0, 2, 0);
  assert.strictEqual(e1.limiteMaximo, 4);
});

teste("segunda completude usa multiplicador 2: pontuação acumulada = 300", () => {
  // Completude 1: carta v:3 no quad 0 (0+3=3=limite). pts=100, mult=2, limit=4.
  // Para completude 2: precisamos soma=4 em algum quad.
  // Injetamos: quad 0 valor=2, uma carta disponível valor=2 (2+2=4=limit=4).
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 2, 0); // completude 1: pts=100, mult=2
  // Injeta quad 0 valor=2 e substitui uma carta disponível por valor=2
  const injetado = Motor.clonarEstado(e1);
  injetado.quadrantes[0].valor = 2;
  const cartaDisponivel = injetado.cartas.find(c => !c.consumida);
  cartaDisponivel.valor = 2;
  const e2 = Motor.aplicarJogada(injetado, cartaDisponivel.id, 0); // 2+2=4=limite → completude 2
  assert.strictEqual(e2.pontuacao, 300, // 100*1 + 100*2 = 300
    `Pontuação esperada 300, obtida ${e2.pontuacao}`);
  assert.strictEqual(e2.multiplicador, 3);
});

teste("completude é atômica: quad reseta, pontuação sobe e limite sobe na mesma operação", () => {
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 2, 0); // completude
  assert.strictEqual(e1.quadrantes[0].valor, 0,    "quad deve ser 0");
  assert.strictEqual(e1.limiteMaximo, 4,            "limite deve ser 4");
  assert.ok(e1.pontuacao > 0,                       "pontuação deve ter aumentado");
});

teste("completude com multiplicador alto calcula pontuação corretamente", () => {
  // multiplicador injetado = 5 → completude deve gerar 100*5 = 500 pontos
  const e0 = Motor.clonarEstado(Motor.criarEstado(1));
  e0.multiplicador = 5;
  const e1 = Motor.aplicarJogada(e0, 2, 0); // 0+3=3=limite=3 → completude
  assert.strictEqual(e1.pontuacao, 500,
    `Esperado 500 pontos, obtido ${e1.pontuacao}`);
});


// =============================================================================
// 5. RODADAS
// =============================================================================

suite("5. Rodadas — nova geração ao consumir 3 cartas");

teste("após consumir 3 cartas, rodada incrementa para 1", () => {
  const e0 = Motor.criarEstado(1);
  assert.strictEqual(e0.rodada, 0);
  const e1 = Motor.aplicarJogada(e0, 0, 0); // carta v:1 quad 0 → 1
  const e2 = Motor.aplicarJogada(e1, 1, 1); // carta v:2 quad 1 → 2
  const e3 = Motor.aplicarJogada(e2, 2, 2); // carta v:3 quad 2 → completude → nova rodada
  assert.strictEqual(e3.rodada, 1, `Rodada esperada 1, obtida ${e3.rodada}`);
});

teste("após nova rodada, há exatamente 3 cartas disponíveis", () => {
  let e = Motor.criarEstado(1);
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);
  e = Motor.aplicarJogada(e, 2, 2);
  const disponiveis = e.cartas.filter(c => !c.consumida);
  assert.strictEqual(disponiveis.length, 3,
    `Esperado 3 cartas disponíveis, obtido ${disponiveis.length}`);
});

teste("_rngState muda após geração de novas cartas", () => {
  const e0 = Motor.criarEstado(42);
  const rngAntes = e0._rngState;
  let e = e0;
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);
  e = Motor.aplicarJogada(e, 2, 2);
  assert.notStrictEqual(e._rngState, rngAntes,
    "_rngState deve mudar após geração de novas cartas");
});

teste("IDs das cartas na nova rodada são maiores que os da rodada anterior", () => {
  let e = Motor.criarEstado(1);
  const idsRodada0 = e.cartas.map(c => c.id);
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);
  e = Motor.aplicarJogada(e, 2, 2);
  const idsRodada1 = e.cartas.map(c => c.id);
  const maxIdAnterior = Math.max(...idsRodada0);
  const minIdNovo = Math.min(...idsRodada1);
  assert.ok(minIdNovo > maxIdAnterior,
    `IDs da nova rodada [${idsRodada1}] devem ser maiores que os anteriores [${idsRodada0}]`);
});

teste("_proximoIdCarta avança em 3 após cada rodada", () => {
  let e = Motor.criarEstado(1);
  const proximoAntes = e._proximoIdCarta; // 3
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);
  e = Motor.aplicarJogada(e, 2, 2);
  assert.strictEqual(e._proximoIdCarta, proximoAntes + 3);
});

teste("multiplicador reseta para 1 se rodada terminar sem completude", () => {
  // Limite injetado = 10 → cartas [1,2,3] não atingem 10 em nenhum quad
  const e0 = Motor.clonarEstado(Motor.criarEstado(1));
  e0.limiteMaximo = 10;
  e0.multiplicador = 3;
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  const e2 = Motor.aplicarJogada(e1, 1, 1);
  const e3 = Motor.aplicarJogada(e2, 2, 2); // fim de rodada, sem nenhuma completude
  assert.strictEqual(e3.multiplicador, 1,
    `Multiplicador deve resetar para 1, obtido: ${e3.multiplicador}`);
});

teste("multiplicador não reseta se rodada teve pelo menos uma completude", () => {
  // Completude com carta v:3 no quad 0 → mult=2. Restam cartas v:1 e v:2.
  // Limite virou 4. 0+1=1<4, 0+2=2<4 → sem nova completude. Fim de rodada.
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 2, 0); // completude → mult=2
  const e2 = Motor.aplicarJogada(e1, 0, 1); // 0+1=1<4
  const e3 = Motor.aplicarJogada(e2, 1, 2); // 0+2=2<4 → fim de rodada
  assert.ok(e3.multiplicador >= 2,
    `Multiplicador deve manter-se ≥ 2, obtido: ${e3.multiplicador}`);
});


// =============================================================================
// 6. GERADOR DE CARTAS
// =============================================================================

suite("6. Gerador de cartas (_interno)");

const {
  gerarValoresCartasComEstado,
  gerarNovasCartas,
  validarConjuntoGerado,
  conjuntoPermiteJogada,
  quadrantesAtivos,
} = Motor._interno;

teste("sempre retorna exatamente 3 valores", () => {
  for (const limite of [3, 5, 9, 15, 30]) {
    const { valores } = gerarValoresCartasComEstado(limite, 12345);
    assert.strictEqual(valores.length, 3,
      `Esperado 3 valores para limite ${limite}, obtido ${valores.length}`);
  }
});

teste("todos os valores estão dentro do intervalo [1, limiteMaximo]", () => {
  for (let seed = 0; seed < 50; seed++) {
    const limite = 3 + (seed % 20);
    const { valores } = gerarValoresCartasComEstado(limite, seed * 1337);
    for (const v of valores) {
      assert.ok(v >= 1 && v <= limite,
        `Valor ${v} fora de [1, ${limite}] com seed ${seed}`);
    }
  }
});

teste("os 3 valores gerados são distintos entre si", () => {
  for (let seed = 0; seed < 100; seed++) {
    const limite = 3 + (seed % 20);
    const { valores } = gerarValoresCartasComEstado(limite, seed * 999);
    assert.strictEqual(new Set(valores).size, 3,
      `Valores repetidos para limite ${limite} seed ${seed}: [${valores}]`);
  }
});

teste("gerarNovasCartas retorna conjunto que permite pelo menos uma jogada", () => {
  const e = Motor.criarEstado(42);
  const resultado = gerarNovasCartas(e);
  assert.ok(resultado !== null, "gerarNovasCartas não deve retornar null em estado normal");
  const permiteJogada = conjuntoPermiteJogada(
    resultado.valores,
    quadrantesAtivos(e),
    e.limiteMaximo
  );
  assert.ok(permiteJogada, "Conjunto gerado deve permitir ao menos uma jogada válida");
});

teste("gerarNovasCartas retorna rngState diferente do original", () => {
  const e = Motor.criarEstado(77);
  const resultado = gerarNovasCartas(e);
  assert.ok(resultado !== null);
  assert.notStrictEqual(resultado.rngState, e._rngState,
    "rngState deve mudar após geração");
});

teste("validarConjuntoGerado não lança erro para conjunto válido", () => {
  assert.doesNotThrow(() => validarConjuntoGerado([1, 2, 3], 5));
  assert.doesNotThrow(() => validarConjuntoGerado([3, 7, 12], 15));
});

teste("validarConjuntoGerado lança erro se não houver exatamente 3 cartas", () => {
  assert.throws(() => validarConjuntoGerado([1, 2], 5),       /esperado 3/i);
  assert.throws(() => validarConjuntoGerado([1, 2, 3, 4], 5), /esperado 3/i);
});

teste("validarConjuntoGerado lança erro se houver valores repetidos", () => {
  assert.throws(() => validarConjuntoGerado([2, 2, 3], 5), /repetidos/i);
});

teste("validarConjuntoGerado lança erro se valor fora do intervalo [1, limite]", () => {
  assert.throws(() => validarConjuntoGerado([0, 2, 3], 5), /fora do intervalo/i);
  assert.throws(() => validarConjuntoGerado([1, 2, 6], 5), /fora do intervalo/i);
});

teste("cartas da primeira rodada são sempre [1, 2, 3] independente da seed", () => {
  for (const seed of [0, 1, 42, 999, 123456]) {
    const e = Motor.criarEstado(seed);
    const valores = e.cartas.map(c => c.valor).sort((a, b) => a - b);
    assert.deepStrictEqual(valores, [1, 2, 3],
      `Rodada inicial deve ser [1,2,3] para seed ${seed}, obtido [${valores}]`);
  }
});


// =============================================================================
// 7. CONDIÇÃO DE DERROTA
// =============================================================================

suite("7. Condição de derrota");

teste("verificarDerrota retorna false quando existem jogadas válidas", () => {
  const e = Motor.criarEstado(1);
  assert.strictEqual(Motor.verificarDerrota(e), false,
    "Estado inicial deve ter jogadas válidas");
});

teste("verificarDerrota retorna true quando nenhuma jogada é possível", () => {
  // limite=3, todos quads valor=2, cartas valor=2: 2+2=4 > 3 → bloqueado
  const e = estadoBloqueado();
  assert.strictEqual(Motor.verificarDerrota(e), true);
});

teste("listarJogadasValidas retorna lista vazia em estado de derrota", () => {
  const e = estadoBloqueado();
  const jogadas = Motor.listarJogadasValidas(e);
  assert.strictEqual(jogadas.length, 0,
    "listarJogadasValidas deve retornar [] em estado bloqueado");
});

teste("quadrante inativo não conta para verificarDerrota", () => {
  // Adiciona um quadrante inativo com espaço — não deve salvar o jogo
  const e = estadoBloqueado();
  e.quadrantes[8].ativo = false;
  e.quadrantes[8].valor = 0; // inativo com espaço — não conta
  assert.strictEqual(Motor.verificarDerrota(e), true,
    "Quadrante inativo não deve salvar o jogo da derrota");
});

teste("fimDeJogo é marcado true após jogada que deixa o tabuleiro sem saída", () => {
  // Estado: único quad ativo tem valor=3 (limite=5). Carta v:1 é a única válida
  // (3+1=4<5). Após a jogada, quad fica com 4, cartas restantes v:2 e v:3:
  // 4+2=6>5 e 4+3=7>5 → bloqueado.
  const e = estadoQueBloqueiaNaProximaJogada();
  const e1 = Motor.aplicarJogada(e, 0, 0); // única jogada válida
  assert.ok(e1.fimDeJogo,
    "fimDeJogo deve ser true quando nenhuma carta restante pode ser jogada");
});

teste("fimDeJogo permanece false enquanto houver jogadas disponíveis", () => {
  let e = Motor.criarEstado(1);
  e = Motor.aplicarJogada(e, 0, 0);
  assert.strictEqual(e.fimDeJogo, false);
});

teste("listarJogadasValidas retorna apenas combinações com quadrantes ativos", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  // Inativa os quadrantes 1 a 8
  for (let i = 1; i < 9; i++) e.quadrantes[i].ativo = false;
  const jogadas = Motor.listarJogadasValidas(e);
  // Com limite=3 e cartas [1,2,3] e apenas quad 0 ativo:
  // carta v:1 → 0+1=1≤3 ✓; carta v:2 → 0+2=2≤3 ✓; carta v:3 → 0+3=3≤3 ✓
  assert.strictEqual(jogadas.length, 3, // 3 cartas × 1 quad ativo
    `Esperado 3 jogadas com 1 quad ativo, obtido ${jogadas.length}`);
  for (const j of jogadas) {
    assert.ok(j.quadrante.ativo, "Todas as jogadas devem ser em quadrantes ativos");
  }
});


// =============================================================================
// 8. INVARIANTES
// =============================================================================

suite("8. Invariantes do estado");

teste("validarInvariantes não lança erro no estado inicial", () => {
  const e = Motor.criarEstado(1);
  assert.doesNotThrow(() => Motor.validarInvariantes(e));
});

teste("validarInvariantes não lança erro após jogadas válidas", () => {
  let e = Motor.criarEstado(42);
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);
  e = Motor.aplicarJogada(e, 2, 0); // completude: 1+2=3=limite
  assert.doesNotThrow(() => Motor.validarInvariantes(e));
});

teste("validarInvariantes lança erro se limiteMaximo < 1", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.limiteMaximo = 0;
  assert.throws(() => Motor.validarInvariantes(e), /limiteMaximo/);
});

teste("validarInvariantes lança erro se quadrante tem valor negativo", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.quadrantes[3].valor = -1;
  assert.throws(() => Motor.validarInvariantes(e), /valor negativo/);
});

teste("validarInvariantes lança erro se quadrante supera limiteMaximo", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.quadrantes[0].valor = e.limiteMaximo + 1;
  assert.throws(() => Motor.validarInvariantes(e), /limiteMaximo/);
});

teste("validarInvariantes lança erro se mais de 3 cartas disponíveis", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.cartas.push({ id: 99, valor: 1, consumida: false });
  assert.throws(() => Motor.validarInvariantes(e), /mais de 3 cartas/);
});

teste("validarInvariantes lança erro se carta tem valor 0", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.cartas[0].valor = 0;
  assert.throws(() => Motor.validarInvariantes(e), /valor inválido/);
});

teste("validarInvariantes lança erro se carta tem valor negativo", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.cartas[0].valor = -5;
  assert.throws(() => Motor.validarInvariantes(e), /valor inválido/);
});

teste("validarInvariantes lança erro se pontuação é negativa", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e.pontuacao = -1;
  assert.throws(() => Motor.validarInvariantes(e), /pontuação negativa/);
});

teste("validarInvariantes lança erro se _proximoIdCarta < 3", () => {
  const e = Motor.clonarEstado(Motor.criarEstado(1));
  e._proximoIdCarta = 2;
  assert.throws(() => Motor.validarInvariantes(e), /_proximoIdCarta/);
});

teste("validarInvariantes passa após múltiplas rodadas", () => {
  let e = Motor.criarEstado(42);
  for (let r = 0; r < 3; r++) {
    const disponiveis = e.cartas.filter(c => !c.consumida);
    for (const carta of disponiveis) {
      e = Motor.aplicarJogada(e, carta.id,
        e.quadrantes.find(q => q.ativo && q.valor + carta.valor <= e.limiteMaximo).id
      );
    }
  }
  assert.doesNotThrow(() => Motor.validarInvariantes(e));
});


// =============================================================================
// 9. DETERMINISMO
// =============================================================================

suite("9. Determinismo — mesma seed, mesmo resultado");

teste("mesma seed → mesmas cartas na rodada inicial", () => {
  const e1 = Motor.criarEstado(12345);
  const e2 = Motor.criarEstado(12345);
  assert.deepStrictEqual(
    e1.cartas.map(c => c.valor),
    e2.cartas.map(c => c.valor)
  );
});

teste("mesma seed → mesmo _rngState após mesma sequência de jogadas", () => {
  function rngApos(seed) {
    let e = Motor.criarEstado(seed);
    e = Motor.aplicarJogada(e, 0, 0);
    e = Motor.aplicarJogada(e, 1, 1);
    e = Motor.aplicarJogada(e, 2, 2);
    return e._rngState;
  }
  assert.strictEqual(rngApos(999), rngApos(999));
});

teste("mesma seed → mesmas cartas após nova rodada", () => {
  function cartasApos(seed) {
    let e = Motor.criarEstado(seed);
    e = Motor.aplicarJogada(e, 0, 0);
    e = Motor.aplicarJogada(e, 1, 1);
    e = Motor.aplicarJogada(e, 2, 2);
    return e.cartas.map(c => c.valor);
  }
  assert.deepStrictEqual(cartasApos(54321), cartasApos(54321));
});

teste("seeds diferentes → cartas diferentes após nova rodada (sem colisões excessivas)", () => {
  function cartasApos(seed) {
    let e = Motor.criarEstado(seed);
    e = Motor.aplicarJogada(e, 0, 0);
    e = Motor.aplicarJogada(e, 1, 1);
    e = Motor.aplicarJogada(e, 2, 2);
    return JSON.stringify(e.cartas.map(c => c.valor));
  }
  let colisoes = 0;
  for (let i = 0; i < 20; i++) {
    if (cartasApos(i * 100) === cartasApos(i * 100 + 37)) colisoes++;
  }
  // Até 3 colisões são aceitáveis (espaço de valores pequeno no início)
  assert.ok(colisoes <= 3,
    `Seeds distintas colidiram em cartas ${colisoes}/20 vezes (limite: 3)`);
});

teste("estado restaurado via JSON produz resultado idêntico ao original", () => {
  let e = Motor.criarEstado(777);
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);

  const snapshot = JSON.parse(JSON.stringify(e));
  const carta = snapshot.cartas.find(c => !c.consumida);

  const eApos    = Motor.aplicarJogada(e,        carta.id, 2);
  const eRestore = Motor.aplicarJogada(snapshot, carta.id, 2);

  assert.deepStrictEqual(eApos.cartas.map(c => c.valor), eRestore.cartas.map(c => c.valor));
  assert.strictEqual(eApos._rngState, eRestore._rngState);
  assert.strictEqual(eApos.pontuacao, eRestore.pontuacao);
});

teste("duas execuções completas com mesma seed produzem pontuação final idêntica", () => {
  function simularPartida(seed) {
    let e = Motor.criarEstado(seed);
    let iteracoes = 0;
    while (!e.fimDeJogo && iteracoes < 500) {
      const jogadas = Motor.listarJogadasValidas(e);
      if (jogadas.length === 0) break;
      const j = jogadas[0];
      e = Motor.aplicarJogada(e, j.carta.id, j.quadrante.id);
      iteracoes++;
    }
    return e.pontuacao;
  }
  const pts1 = simularPartida(31415);
  const pts2 = simularPartida(31415);
  assert.strictEqual(pts1, pts2,
    `Pontuação deve ser idêntica: ${pts1} vs ${pts2}`);
});


// =============================================================================
// 10. EVENTOS DE ÁUDIO
// =============================================================================

suite("10. Eventos de áudio — handler desacoplado");

teste("card_applied é emitido em jogada válida", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  const e = Motor.criarEstado(1);
  Motor.aplicarJogada(e, 0, 0);
  Motor.removerHandlerAudio();
  assert.ok(eventos.includes("card_applied"), `Esperado card_applied, recebido: [${eventos}]`);
});

teste("invalid_move é emitido em jogada inválida", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  Motor.aplicarJogada(e1, 2, 0); // 1+3=4>3 → inválida
  Motor.removerHandlerAudio();
  assert.ok(eventos.includes("invalid_move"), `Esperado invalid_move, recebido: [${eventos}]`);
});

teste("quadrant_completed e limit_increased são emitidos na completude", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  const e = Motor.criarEstado(1);
  Motor.aplicarJogada(e, 2, 0); // 0+3=3=limite → completude
  Motor.removerHandlerAudio();
  assert.ok(eventos.includes("quadrant_completed"), "Esperado quadrant_completed");
  assert.ok(eventos.includes("limit_increased"),    "Esperado limit_increased");
});

teste("new_cards_generated é emitido após fim de rodada", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  let e = Motor.criarEstado(1);
  e = Motor.aplicarJogada(e, 0, 0);
  e = Motor.aplicarJogada(e, 1, 1);
  e = Motor.aplicarJogada(e, 2, 2);
  Motor.removerHandlerAudio();
  assert.ok(eventos.includes("new_cards_generated"), "Esperado new_cards_generated");
});

teste("game_over é emitido quando derrota é detectada", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  const e = estadoQueBloqueiaNaProximaJogada();
  Motor.aplicarJogada(e, 0, 0);
  Motor.removerHandlerAudio();
  assert.ok(eventos.includes("game_over"), "Esperado game_over");
});

teste("sem handler registrado, eventos não causam erro", () => {
  Motor.removerHandlerAudio();
  const e = Motor.criarEstado(1);
  assert.doesNotThrow(() => Motor.aplicarJogada(e, 0, 0));
});

teste("registrarHandlerAudio lança erro se argumento não for função", () => {
  assert.throws(() => Motor.registrarHandlerAudio("string"),  /Handler deve ser uma função/);
  assert.throws(() => Motor.registrarHandlerAudio(null),      /Handler deve ser uma função/);
  assert.throws(() => Motor.registrarHandlerAudio(42),        /Handler deve ser uma função/);
  Motor.removerHandlerAudio();
});

teste("ordem na completude: card_applied → quadrant_completed → limit_increased", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  const e = Motor.criarEstado(1);
  Motor.aplicarJogada(e, 2, 0); // completude
  Motor.removerHandlerAudio();
  const i1 = eventos.indexOf("card_applied");
  const i2 = eventos.indexOf("quadrant_completed");
  const i3 = eventos.indexOf("limit_increased");
  assert.ok(i1 !== -1 && i2 !== -1 && i3 !== -1, "Todos os eventos devem ter sido emitidos");
  assert.ok(i1 < i2, `card_applied (${i1}) deve preceder quadrant_completed (${i2})`);
  assert.ok(i2 < i3, `quadrant_completed (${i2}) deve preceder limit_increased (${i3})`);
});

teste("card_applied não é emitido em jogada inválida", () => {
  const eventos = [];
  Motor.registrarHandlerAudio(n => eventos.push(n));
  const e0 = Motor.criarEstado(1);
  const e1 = Motor.aplicarJogada(e0, 0, 0);
  eventos.length = 0; // limpa eventos da jogada anterior
  Motor.aplicarJogada(e1, 2, 0); // 1+3=4>3 → inválida
  Motor.removerHandlerAudio();
  assert.ok(!eventos.includes("card_applied"),
    "card_applied não deve ser emitido em jogada inválida");
});


// =============================================================================
// 11. LCG E SHUFFLE INTERNO
// =============================================================================

suite("11. LCG e shuffle interno (_interno)");

const { lcgStep, shuffleComEstado } = Motor._interno;

teste("lcgStep retorna value em [0, 1)", () => {
  for (const seed of [0, 1, 42, 0xFFFFFFFF, 123456789]) {
    const { value } = lcgStep(seed);
    assert.ok(value >= 0 && value < 1,
      `lcgStep(${seed}).value = ${value} fora de [0, 1)`);
  }
});

teste("lcgStep é determinístico para mesma entrada", () => {
  const r1 = lcgStep(42);
  const r2 = lcgStep(42);
  assert.strictEqual(r1.next,  r2.next);
  assert.strictEqual(r1.value, r2.value);
});

teste("lcgStep produz next diferente do state de entrada", () => {
  const { next } = lcgStep(42);
  assert.notStrictEqual(next, 42);
});

teste("shuffleComEstado preserva todos os elementos", () => {
  const original = [1, 2, 3, 4, 5];
  const { array } = shuffleComEstado(99, original);
  assert.deepStrictEqual(
    array.slice().sort((a, b) => a - b),
    original.slice().sort((a, b) => a - b),
    "Elementos devem ser preservados após shuffle"
  );
});

teste("shuffleComEstado não muta o array original", () => {
  const original = [10, 20, 30];
  const copia = [...original];
  shuffleComEstado(7, original);
  assert.deepStrictEqual(original, copia, "Array original não deve ser mutado");
});

teste("shuffleComEstado devolve rngState diferente do recebido (para arrays > 1)", () => {
  const { rngState } = shuffleComEstado(42, [1, 2, 3]);
  assert.notStrictEqual(rngState, 42);
});

teste("shuffleComEstado é determinístico: mesma seed e array → mesmo resultado", () => {
  const { array: a1 } = shuffleComEstado(555, [1, 2, 3, 4, 5, 6]);
  const { array: a2 } = shuffleComEstado(555, [1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(a1, a2, "Shuffle deve ser idêntico para mesma seed");
});

teste("shuffleComEstado com seeds diferentes produz resultados diferentes", () => {
  const { array: a1 } = shuffleComEstado(1,    [1, 2, 3, 4, 5, 6, 7, 8]);
  const { array: a2 } = shuffleComEstado(9999, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.notDeepStrictEqual(a1, a2,
    "Seeds distintas devem (com alta probabilidade) produzir shuffles distintos");
});


// =============================================================================
// SUMÁRIO FINAL
// =============================================================================

const total = _passaram + _falharam;
console.log(`\n${"=".repeat(50)}`);
console.log(`Resultado: ${_passaram}/${total} testes passaram`);
if (_falharam > 0) {
  console.log(`           ${_falharam} FALHARAM`);
  process.exitCode = 1;
} else {
  console.log("           Todos os testes passaram.");
}
console.log("=".repeat(50));
