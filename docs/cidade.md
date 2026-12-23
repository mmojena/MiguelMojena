# A cidade

23 de dezembro de 2026. Substitui a identidade "Pedra-chave" e a página de cinco seções descritas em `identidade-visual.md`, `planejamento-marca-e-portfolio.md` e `validacao-remodelagem.md`, que ficam como histórico.

## Ideia

O portfólio é uma noite só, numa cidade só. Rolar a página voa a câmera das 18:07 às 05:58, e o relógio do cabeçalho acompanha.

| Seção | Hora | O que acontece |
| --- | --- | --- |
| `#profile` | 18:07 | O nome é uma anamorfose: luz projetada nos prédios. Só se lê da câmera de abertura e se desfaz quando ela desce. |
| `#mojena` | 23:47 | A Mojena é a única torre violeta. A conversa de exemplo corre ao lado e depois cada andar acende uma parte do produto. |
| `#work` | 00:35 | A cidade se dobra num anel por cima da câmera enquanto passam Locus, Silomé e Antônia Mojena. |
| `#sobre` | 04:20 | Miguel em pé atrás dos prédios, do tamanho deles. |
| `#contact` | 05:40 | O sinal: o símbolo projetado nas nuvens a partir da torre da Mojena. |

Tom do texto: portfólio, não venda. Sem frase motivacional, sem oferta de serviço.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `index.html` | Todo o conteúdo, em português. |
| `assets/city.js` | A cidade em WebGL2, sem dependência. Cada enquadramento é uma linha em `shots()`. |
| `assets/site.css` | Aparência da página e do modo construção. |
| `assets/site.js` | Inglês e espanhol, menu, relógio, cena da Mojena e botão do sinal. |
| `assets/build-mode.js` | Os agentes. Na abertura, puxam torres do chão e acendem o nome (`tower` e `name`). O resto está em `modo-construcao.md`. |
| `assets/blueprint.js` | Plantas das capturas e lente de raio-x. Sem mudança. |

`window.mmCity` é a única ponte entre a cidade e o resto: `takeOver`, `pull` e `tower` para os agentes, `floor` para os andares da Mojena, `signal` para o contato.

## Quando algo falta

- Sem WebGL2, ou com WebGL por software: a página vira texto e capturas sobre cor chapada. O nome aparece como letra comum.
- Com movimento reduzido: sem voo e sem agentes. Cada seção mostra um quadro parado.
- Sem JavaScript: o conteúdo inteiro em português, de cima a baixo.
- GPU lenta: a resolução cai em dois passos. Se metade dos pixels não muda nada, o limite é da bateria e a nitidez volta.
- Página parada: metade dos quadros.

## Capturas dos projetos

Silomé refeita em 23/12/2026, porque o site mudou. Para refazer outra: captura de 1600 × 1000 (computador) e 780 × 975 (celular) em WebP, e a planta em `assets/projects/blueprint/` com o mesmo nome em AVIF, como em `modo-construcao.md`.

O card do Locus está sem link porque `locusmt.tech` não responde. Quando o servidor voltar, basta trocar a `<div class="project__preview">` por um `<a>` igual ao dos outros e acrescentar o `<a class="link">`.
