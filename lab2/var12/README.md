## Комп'ютерні системи імітаційного моделювання
## СПм-25-1, **Раптанов Данііл Андрійович**
### Лабораторна робота №**2** (План «Б»). Редагування імітаційних моделей у середовищі NetLogo

<br>

### Варіант 12 (додатковий за Планом «Б»), базова модель:
[Muscle Development](http://www.netlogoweb.org/launch#http://www.netlogoweb.org/assets/modelslib/Sample%20Models/Biology/Muscle%20Development.nlogo)  
Модифікований файл моделі: [Muscle_Development_Lab2.nlogo](src/Muscle_Development_Lab2.nlogo)

<br>

### Внесені зміни у вихідну логіку моделі (завдання варіанту №12):
Згідно з індивідуальним завданням варіанту №12 (модель **Muscle Development**), реалізовано такі розширення:
1. **Фактор якості харчування (`nutrition-quality`, 0–100%):** у процедурі `grow` введено множник ефективності анаболічного синтезу `nutrition-factor = 0.94 + 0.12 * (nutrition-quality / 100)`, який масштабує приріст м'язових волокон залежно від якості раціону.
2. **Тимчасові випадкові відхилення від режиму (`deviation-chance`, `deviation-magnitude`):** додано репортер `deviate-value` та змінні `eff-intensity`, `eff-sleep`, `next-workout-tick`, що з імовірністю `deviation-chance` (%) вносять випадкове тимчасове відхилення до `±deviation-magnitude` (%) в інтенсивність тренування, інтервал між тренуваннями та тривалість сну.
3. **Оцінка реалізації генетичного потенціалу:** додано глобальну змінну `max-muscle-mass = sum [max-size] of muscle-fibers`, репортер `percent-of-max-mass`, монітор `% of Max Mass` та другу криву `max-muscle` на графіку `Muscle Development`.

```netlogo
to-report deviate-value [ base-val min-val max-val ]
  ifelse random-float 100 < deviation-chance [
    let delta base-val * (deviation-magnitude / 100) * ((random-float 2.0) - 1.0)
    report max (list min-val (min (list max-val (base-val + delta))))
  ] [
    report base-val
  ]
end

to go
  perform-daily-activity
  if lift? and (ticks >= next-workout-tick) [
    set eff-intensity deviate-value intensity 50 100
    lift-weights
    let next-gap round (deviate-value days-between-workouts 1 30)
    set next-workout-tick ticks + max (list 1 next-gap)
  ]
  set eff-sleep deviate-value hours-of-sleep 0 12
  sleep
  regulate-hormones
  develop-muscle
  set muscle-mass sum [fiber-size] of muscle-fibers
  tick
end

to grow
  let nutrition-factor (0.94 + 0.12 * (nutrition-quality / 100))
  set fiber-size (fiber-size - 0.20 * (log catabolic-hormone 10))
  set fiber-size (fiber-size + 0.20 * nutrition-factor * min (list (log anabolic-hormone 10)
                                                                   (1.05 * log catabolic-hormone 10)))
end

to-report percent-of-max-mass
  ifelse max-muscle-mass > 0 [
    report precision ((muscle-mass / max-muscle-mass) * 100) 1
  ] [
    report 0
  ]
end
```

### Візуалізація модифікованої моделі в NetLogo Web:
![Інтерфейс модифікованої моделі Muscle_Development_Lab2](screenshots/netlogo_lab2_setup.png)

![Стан моделі при низькій якості харчування (nutrition-quality = 20%, deviation-chance = 0%)](screenshots/netlogo_lab2_low_nutr.png)

![Стан моделі при високій якості харчування та відхиленнях режиму (nutrition-quality = 100%, deviation-chance = 50%)](screenshots/netlogo_lab2_high_nutr.png)

<br>

### Обчислювальні експерименти
Проведено факторний експеримент у NetLogo 6.4.0 (`T = 500` тактів, 3 прогони на точку, `intensity = 95%`, `hours-of-sleep = 8 год`, `days-between-workouts = 5 дн.`, `deviation-magnitude = 40%`) із рівномірним кроком `nutrition-quality ∈ {20, 40, 60, 80, 100}%` (крок `20%`) для двох режимів: стабільного (`deviation-chance = 0%`) та варіативного (`deviation-chance = 50%`).

#### Режим А: стабільний режим (`deviation-chance = 0%`)
| № | nutrition-quality | muscle-mass / 100 | % of Max Mass | mean anabolic-hormone |
|---|---|---|---|---|
| 1 | 20% | 23.09 | 57.17% | 173.63 |
| 2 | 40% | 23.03 | 56.57% | 173.76 |
| 3 | 60% | 24.18 | 59.67% | 173.92 |
| 4 | 80% | 30.07 | 75.13% | 174.99 |
| 5 | 100% | 38.72 | 95.50% | 176.07 |

#### Режим Б: тимчасові відхилення режиму (`deviation-chance = 50%`, `deviation-magnitude = 40%`)
| № | nutrition-quality | muscle-mass / 100 | % of Max Mass | mean anabolic-hormone |
|---|---|---|---|---|
| 1 | 20% | 22.53 | 55.73% | 186.08 |
| 2 | 40% | 27.12 | 66.57% | 188.97 |
| 3 | 60% | 28.29 | 70.10% | 184.00 |
| 4 | 80% | 36.14 | 89.83% | 187.77 |
| 5 | 100% | 40.03 | 98.27% | 189.51 |

![Вплив якості харчування та відхилень режиму на м'язову масу](screenshots/chart_l2_nutrition_mass.png)

![Досягнення генетичного потенціалу м'язів (% of Max Mass)](screenshots/chart_l2_percent_max.png)

### Висновки:
Модифікація моделі **Muscle Development** (`Muscle_Development_Lab2.nlogo`) за додатковим варіантом №12 дозволила дослідити спільний вплив харчування та тимчасових відхилень тренувального режиму. Підвищення `nutrition-quality` з `20%` до `100%` збільшує підсумкову м'язову масу на **+67,7%** у стабільному режимі (з `23.09` до `38.72`, або з `57.17%` до `95.50%` генетичного максимуму) та на **+77,7%** у режимі з відхиленнями (з `22.53` до `40.03`, або до `98.27%` максимуму). При жорсткому базовому режимі (`intensity = 95%`, `days = 5`) помірна стохастична варіативність (`deviation-chance = 50%`) відіграє роль природної періодизації навантаження, зменшуючи катаболічне перенавантаження та підсилюючи анаболічний відгук за достатньої якості харчування (`≥ 40%`).
