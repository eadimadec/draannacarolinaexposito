# Paleta, tipografia e movimento

O site apresenta duas especialidades com o mesmo peso. Cada uma tem a sua cor. O petróleo é a cor da marca, usada no topo, na seção "A consulta", no agendamento final e no rodapé. As seções alternam branco, névoa e petróleo para que cada bloco se separe com clareza.

| Nome | Hex | Uso |
| --- | --- | --- |
| Petróleo | `#0D3438` | Cabeçalho, hero, "A consulta", agendamento final, botões gerais |
| Petróleo escuro | `#082427` | Rodapé, hover dos botões |
| Névoa | `#E7EEED` | Seções alternadas (Sobre, Valores, Dúvidas) e cartões de locais |
| Branco | `#FFFFFF` | Seções alternadas e cartões |
| Tinta | `#10292D` | Texto principal |
| Tinta suave | `#4B5F63` | Texto secundário |
| Pediatria | `#0B7A68` / tom claro `#D9EEE9` | Cartão, botão, valores e datas da trajetória |
| Genética | `#5B3F8E` / tom claro `#E9E4F3` | Cartão, botão e valores de genética |
| Âmbar | `#E9A23B` | Só no heredograma, nos passos da consulta e no foco do teclado sobre fundo escuro |
| WhatsApp | `#1F7A4D` | Botão flutuante, barra mobile e rodapé |

## Tipografia

Família Red Hat, em dois papéis:

- **Red Hat Display** (500–600): nome da médica, títulos e números dos passos.
- **Red Hat Text** (400–600): texto corrido, navegação, botões, valores e datas. Valores e anos usam algarismos tabulares (`tabular-nums`) para alinhar.

Sem fonte monoespaçada e sem rótulos em caixa alta com espaçamento largo.

## Movimento

- **Heredograma do hero** (SVG): a árvore genealógica se desenha geração por geração (I, II, III) e termina na criança marcada em âmbar, indicada pela seta, como na notação usada em genética. A foto da médica se revela no centro.
- **Pediatria** (SVG): curva de crescimento com os percentis 3, 15, 50, 85 e 97. As curvas se desenham e um ponto percorre a mediana uma vez, marcando as consultas de puericultura. Depois, o ponto acompanha o cursor (ou o dedo) e mostra a idade.
- **Genética** (SVG): cariótipo com 12 pares de cromossomos alinhados pelo centrômero. Eles se erguem em sequência quando a arte entra na tela; o par sob o cursor se destaca.
- **Títulos**: entram palavra por palavra, subindo de uma máscara.
- **Blocos**: sobem com atraso curto entre itens vizinhos. O banner do Sobre abre como cortina.
- **A consulta**: um traço âmbar se desenha sob o número de cada passo.
- **Trajetória**: um trilho verde se preenche com a leitura e os marcos acendem ao passar.
- **Cabeçalho**: barra âmbar de progresso de leitura; esconde ao descer e volta ao subir.
- **Desktop**: foto e heredograma em camadas que seguem o cursor, botões com leve atração magnética, cartões com luz que segue o cursor.

O único loop é o anel discreto do botão flutuante do WhatsApp, a cada 5 segundos. Tudo fica parado, no quadro final, para quem prefere movimento reduzido.
