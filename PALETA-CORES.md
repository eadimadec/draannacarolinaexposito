# Paleta e tipografia

O site apresenta duas especialidades com o mesmo peso. Cada uma tem a sua cor; o verde-escuro é a cor neutra da marca, usada em textos e nos botões gerais de agendamento.

| Nome | Hex | Uso |
|---|---|---|
| Papel | `#F6F7F5` | Fundo principal |
| Branco | `#FFFFFF` | Seções alternadas e cartões |
| Tinta | `#15302B` | Texto, botões gerais, seção "A consulta", rodapé |
| Tinta suave | `#4A5F5A` | Texto secundário |
| Pediatria | `#2E7A66` / tom claro `#E4F0EA` | Painel, botão e marcadores de pediatria |
| Genética | `#7A4470` / tom claro `#F2E9F0` | Painel, botão e marcadores de genética |
| WhatsApp | `#1F7A4D` | Botão flutuante, barra mobile e rodapé |

## Tipografia

- **Newsreader** (serifada, 300–500): nome da médica, títulos e valores.
- **Figtree** (sem serifa, 400–700): texto corrido, navegação e botões.

## Animações

- **Hélice do hero** (canvas): dupla hélice com um fio verde (pediatria) e um ameixa (genética). Ela se forma ao carregar a página, gira devagar, acelera um pouco ao rolar e se abre onde o mouse passa. No celular vira uma faixa horizontal abaixo da foto.
- **Pediatria** (SVG): curva de crescimento com os percentis 3, 15, 50, 85 e 97. As curvas se desenham e um ponto percorre a mediana, marcando as consultas de puericultura.
- **Genética** (canvas): dupla hélice horizontal. Ao passar o mouse, os pares de bases se separam naquele ponto.
- **Agendamento final**: a curva da pediatria se redesenha e a hélice da genética desliza quando o mouse passa.
- A foto do hero se revela e o nome sobe linha por linha; o restante aparece com revelações discretas ao rolar.

As animações rodam só quando estão visíveis na tela e ficam paradas, no quadro final, para quem prefere movimento reduzido.
