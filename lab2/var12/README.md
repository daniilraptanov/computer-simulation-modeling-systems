## Комп'ютерні системи імітаційного моделювання
## СПм-25-1, **Раптанов Данііл Андрійович**
### Лабораторна робота №**2**. Редагування імітаційних моделей у середовищі NetLogo

<br>

### Варіант 12, базова модель:
[Muscle Development](http://www.netlogoweb.org/launch#http://www.netlogoweb.org/assets/modelslib/Sample%20Models/Biology/Muscle%20Development.nlogo)  
Модифікований файл моделі: [Muscle_Development_Lab2.nlogo](src/Muscle_Development_Lab2.nlogo)

<br>

### Внесені зміни у вихідну логіку моделі, за варіантом:

**1. Фактор якості харчування (`nutrition-quality`, `0 – 100%`).**  
На інтерфейс винесено слайдер **`nutrition-quality`** (`0 – 100%`, базове значення `80%`), а у процедурі `grow` введено множник ефективності анаболічного синтезу `nutrition-factor = 0.94 + 0.12 * (nutrition-quality / 100)`, який масштабує приріст м'язових волокон залежно від якості раціону.

**2. Тимчасові випадкові відхилення від режиму (`deviation-chance`, `deviation-magnitude`).**  
Додано слайдери ймовірності (`deviation-chance`, `0 – 100%`) та амплітуди (`deviation-magnitude`, `0 – 50%`) відхилень, репортер `deviate-value` і глобальні змінні `eff-intensity`, `eff-sleep`, `next-workout-tick`, що вносять випадкове тимчасове відхилення до `±deviation-magnitude` (%) в інтенсивність тренування, інтервал між тренуваннями та тривалість сну:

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
  ;; тимчасове відхилення інтенсивності та інтервалу тренувань
  if lift? and (ticks >= next-workout-tick) [
    set eff-intensity deviate-value intensity 50 100
    lift-weights
    let next-gap round (deviate-value days-between-workouts 1 30)
    set next-workout-tick ticks + max (list 1 next-gap)
  ]
  ;; тимчасове відхилення тривалості сну
  set eff-sleep deviate-value hours-of-sleep 0 12
  sleep
  regulate-hormones
  develop-muscle
  set muscle-mass sum [fiber-size] of muscle-fibers
  tick
end
```

<br>

### Внесені зміни у вихідну логіку моделі, на власний розсуд:

**1. Механізм катаболічної перетренованості та відновлення м'язових волокон (перемикач `overtraining-risk?`).**  
У вихідній моделі надто часті тренування знижують м'язову масу лише опосередковано через гормональний баланс, але не враховують накопичення локальних мікротравм м'язового волокна. На власний розсуд реалізовано повноцінний механізм перетренованості, керований перемикачем **`overtraining-risk?`**:
- до атрибутів агентів `muscle-fibers-own` додано лічильник **`fatigued-days`** (залишок днів відновлення після перетренованості);
- у `globals` задано порогові та штрафні параметри: **`catabolic-overload-threshold = 185`**, **`fatigue-duration = 4`** дні, **`fatigue-catabolic-penalty = 0.08`**, а також накопичувальний лічильник епізодів **`overtraining-events`**;
- у процедурі **`lift-weights`** перетреноване волокно (`fatigued-days > 0`) при повторному тренуванні не формує анаболічного відгуку й отримує лише залишковий катаболічний стрес (`+12`);
- у процедурі **`grow`** перевищення порога `catabolic-hormone > 185` переводить здорове волокно у стан перетренованості (`fatigued-days = 4`, `overtraining-events + 1`): його анаболічний приріст зменшується вдвічі (`0.5 * nutrition-factor`), а атрофія посилюється на `-0.08`. За достатнього глибокого сну (`eff-sleep >= 9`) відновлення прискорюється вдвічі (`fatigued-days - 2` замість `- 1`);
- у **`regulate-muscle-fibers`** перетреновані волокна підсвічуються фіолетовим кольором (`violet`), а на інтерфейс винесено монітори **`Overtrained %`** (`overtrained-percent`) та **`Overtrain Evts`** (`overtraining-events`):

```netlogo
to lift-weights
  ask muscle-fibers [
    if (random-float 1.0 < (eff-intensity / 100) * (eff-intensity / 100)) [
      ifelse overtraining-risk? and (fatigued-days > 0) [
        ;; перетреноване волокно не формує анаболічного відгуку і зазнає залишкового катаболічного стресу
        set catabolic-hormone catabolic-hormone + 12
      ] [
        set anabolic-hormone anabolic-hormone + (log fiber-size 10) * 55
        set catabolic-hormone catabolic-hormone + (log fiber-size 10) * 44
      ]
    ]
  ]
end

to grow
  let nutrition-factor (0.94 + 0.12 * (nutrition-quality / 100))
  ifelse overtraining-risk? [
    if (catabolic-hormone > catabolic-overload-threshold) and (fatigued-days = 0) [
      set fatigued-days fatigue-duration
      set overtraining-events overtraining-events + 1
    ]
    ifelse fatigued-days > 0 [
      set fiber-size (fiber-size - 0.20 * (log catabolic-hormone 10) - fatigue-catabolic-penalty)
      set fiber-size (fiber-size + 0.20 * (0.5 * nutrition-factor) * min (list (log anabolic-hormone 10)
                                                                               (1.05 * log catabolic-hormone 10)))
      ifelse eff-sleep >= 9 [
        set fatigued-days max (list 0 (fatigued-days - 2))
      ] [
        set fatigued-days fatigued-days - 1
      ]
    ] [
      set fiber-size (fiber-size - 0.20 * (log catabolic-hormone 10))
      set fiber-size (fiber-size + 0.20 * nutrition-factor * min (list (log anabolic-hormone 10)
                                                                       (1.05 * log catabolic-hormone 10)))
    ]
  ] [
    set fiber-size (fiber-size - 0.20 * (log catabolic-hormone 10))
    set fiber-size (fiber-size + 0.20 * nutrition-factor * min (list (log anabolic-hormone 10)
                                                                     (1.05 * log catabolic-hormone 10)))
  ]
end

to regulate-muscle-fibers
  if (fiber-size < 1) [ set fiber-size 1 ]
  if (fiber-size > max-size) [ set fiber-size max-size ]
  ifelse overtraining-risk? and (fatigued-days > 0) [
    set color scale-color violet fiber-size (-0.5 * max-size) (3 * max-size)
  ] [
    set color scale-color red fiber-size (-0.5 * max-size) (3 * max-size)
  ]
  set size max list 0.2 (min list 1 (fiber-size / 20))
end

to-report overtrained-percent
  ifelse count muscle-fibers > 0 [
    report precision (100 * count muscle-fibers with [fatigued-days > 0] / count muscle-fibers) 1
  ] [
    report 0
  ]
end
```

**2. Оцінка реалізації генетичного потенціалу м'язів (`max-muscle-mass`, монітор `% of Max Mass` та крива `max-muscle`).**  
У процедурі `setup` обчислюється теоретична максимальна м'язова маса `max-muscle-mass = sum [max-size] of muscle-fibers`, додано репортер `percent-of-max-mass`, монітор **`% of Max Mass`** на інтерфейсі та другу криву **`max-muscle`** на графіку `Muscle Development`:

```netlogo
to-report percent-of-max-mass
  ifelse max-muscle-mass > 0 [
    report precision ((muscle-mass / max-muscle-mass) * 100) 1
  ] [
    report 0
  ]
end
```

<br>

### Візуалізація модифікованої моделі в NetLogo 6.4.0:
![Початковий стан інтерфейсу модифікованої моделі Muscle_Development_Lab2 (T = 0)](screenshots/netlogo_lab2_setup.png)

![Стан моделі при низькій якості харчування (nutrition-quality = 20%, deviation-chance = 0%, overtraining-risk? = false, T = 500)](screenshots/netlogo_lab2_low_nutr.png)

![Стан моделі при високій якості харчування та відхиленнях режиму (nutrition-quality = 100%, deviation-chance = 50%, overtraining-risk? = false, T = 500)](screenshots/netlogo_lab2_high_nutr.png)

<br>

### Обчислювальні експерименти

#### Експеримент 1. Вплив якості харчування (`nutrition-quality`) та тимчасових відхилень режиму (`deviation-chance`)
- **Фіксовані параметри:** `lift? = true`, `intensity = 95%`, `hours-of-sleep = 8 год`, `days-between-workouts = 5 дн.`, `%-slow-twitch-fibers = 50%`, `deviation-magnitude = 40%`, `overtraining-risk? = false`, `T = 500` тактів (усереднення за 3 прогонами у BehaviorSpace NetLogo 6.4.0).
- **Змінні параметри:** `nutrition-quality ∈ {20%, 40%, 60%, 80%, 100%}` (рівномірний крок `20%`) для стабільного (`deviation-chance = 0%`) та варіативного (`deviation-chance = 50%`) режимів.

##### Режим А: стабільний режим (`deviation-chance = 0%`)
| № | `nutrition-quality` | `muscle-mass / 100` | `% of Max Mass` | `mean anabolic` | `mean catabolic` |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 20% | 22.80 | 56.2% | 173.55 | 117.27 |
| 2 | 40% | 23.13 | 57.2% | 173.68 | 161.27 |
| 3 | 60% | 24.05 | 59.0% | 173.89 | 177.35 |
| 4 | 80% | 30.07 | 74.3% | 174.99 | 218.19 |
| 5 | 100% | 38.63 | 95.8% | 176.08 | 220.60 |

##### Режим Б: тимчасові відхилення режиму (`deviation-chance = 50%`, `deviation-magnitude = 40%`)
| № | `nutrition-quality` | `muscle-mass / 100` | `% of Max Mass` | `mean anabolic` | `mean catabolic` |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 20% | 22.96 | 56.6% | 189.56 | 107.50 |
| 2 | 40% | 27.10 | 67.3% | 178.70 | 181.51 |
| 3 | 60% | 28.47 | 70.4% | 190.34 | 211.58 |
| 4 | 80% | 35.87 | 89.5% | 193.72 | 221.94 |
| 5 | 100% | 40.09 | 98.5% | 188.67 | 235.47 |

![Вплив якості харчування та відхилень режиму на м'язову масу](screenshots/chart_l2_nutrition_mass.png)

![Досягнення генетичного потенціалу м'язів (% of Max Mass)](screenshots/chart_l2_percent_max.png)

<br>

#### Експеримент 2. Вплив механізму перетренованості (`overtraining-risk?`) залежно від інтервалу між тренуваннями (`days-between-workouts`)
- **Фіксовані параметри:** `lift? = true`, `intensity = 95%`, `hours-of-sleep = 8 год`, `%-slow-twitch-fibers = 50%`, `nutrition-quality = 80%`, `deviation-chance = 20%`, `deviation-magnitude = 25%`, `T = 500` тактів (усереднення за 3 прогонами).
- **Змінні параметри:** `days-between-workouts ∈ {2, 4, 6, 8, 10}` днів (рівномірний крок `2` дні) при `overtraining-risk? = false` та `overtraining-risk? = true`.

| № | Інтервал (`days`) | Маса (`off`) | `% Max` (`off`) | Маса (`on`) | `% Max` (`on`) | Δ маси (%) | `Overtrained %` (`on`) | `Overtrain Evts` (`on`) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 2 | 13.60 | 34.0% | 9.11 | 22.6% | -33.0% | 5.3% | 4089.7 |
| 2 | 4 | 21.95 | 54.4% | 18.67 | 46.0% | -14.9% | 28.8% | 3591.7 |
| 3 | 6 | 39.53 | 97.2% | 32.82 | 80.9% | -17.0% | 25.5% | 2123.0 |
| 4 | 8 | 40.30 | 100.0% | 40.30 | 100.0% | 0.0% | 0.0% | 0.0 |
| 5 | 10 | 40.67 | 99.9% | 40.43 | 100.0% | -0.6% | 0.0% | 0.0 |

![Стан моделі при частих тренуваннях без урахування перетренованості (days = 2, overtraining-risk? = false, T = 500)](screenshots/netlogo_lab2_overtrain_off.png)

![Стан моделі при частих тренуваннях з увімкненим механізмом перетренованості (days = 2, overtraining-risk? = true, T = 513 — фіолетові перетреновані волокна)](screenshots/netlogo_lab2_overtrain_on.png)

![Вплив механізму перетренованості (overtraining-risk?) на м'язову масу залежно від інтервалу між тренуваннями](screenshots/chart_l2_overtraining_mass.png)

<br>

### Висновки:
1. Реалізовано всі модифікації моделі **Muscle Development** (`Muscle_Development_Lab2.nlogo`) за варіантом №12 (фактор якості харчування `nutrition-quality` та стохастичні тимчасові відхилення режиму `deviation-chance` / `deviation-magnitude`) і власні доробки: механізм катаболічної перетренованості `overtraining-risk?` із візуалізацією перетренованих волокон та метрики досягнення генетичного максимуму (`max-muscle-mass`, `% of Max Mass`).
2. **За результатами Експерименту 1**, якість харчування є визначальним чинником гіпертрофії: підвищення `nutrition-quality` з `20%` до `100%` збільшує підсумкову м'язову масу на **+69.4%** у стабільному режимі (з `22.80` до `38.63`, або з `56.2%` до `95.8%` генетичного максимуму) та на **+74.6%** у режимі з відхиленнями (з `22.96` до `40.09`, або з `56.6%` до `98.5%` максимуму). При напруженому базовому режимі (`intensity = 95%`, `days = 5`) стохастична варіативність (`deviation-chance = 50%`) виконує роль природної періодизації навантаження й підвищує підсумкову масу на всіх рівнях раціону (найбільше при `nutrition-quality = 80%`: `35.87` проти `30.07`).
3. **За результатами Експерименту 2**, увімкнення механізму `overtraining-risk? = true` реалістично відтворює ефект перетренованості при недостатньому відновленні між тренуваннями: при `days = 2` м'язова маса знижується на **-33.0%** (`9.11` проти `13.60`, у середньому `4089.7` епізодів перетренованості), при `days = 4` — на **-14.9%** (`18.67` проти `21.95`, `3591.7` епізодів), при `days = 6` — на **-17.0%** (`32.82` проти `39.53`, `2123.0` епізодів). Починаючи з інтервалу **`days >= 8`** днів, кількість епізодів перетренованості падає до **`0`**, а криві для `overtraining-risk? = false` і `true` повністю сходяться (`40.30` проти `40.30`, різниця `0.0%` при `days = 8`; `40.67` проти `40.43`, різниця `-0.6%` при `days = 10`, досягнення `100.0%` генетичного максимуму).
