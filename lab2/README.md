## Комп'ютерні системи імітаційного моделювання
## СПм-25-1, **Раптанов Данііл Андрійович**
### Лабораторна робота №**2**. Редагування імітаційних моделей у середовищі NetLogo

<br>

### Варіант 13, модель у середовищі NetLogo:
[Fruit Wars](http://www.netlogoweb.org/launch#http://www.netlogoweb.org/assets/modelslib/Sample%20Models/Social%20Science/Economics/Fruit%20Wars.nlogo)

<br>

### Внесені зміни у вихідну логіку моделі, за варіантом:

**1. Генерація отруйних кущів із заданою користувачем імовірністю та окремим кольором ягід.**  
До атрибутів кущів `fruit-bushes-own` додано прапорець `poisonous?`, а на інтерфейс винесено слайдер **`poison-bush-chance`** (`0 – 100%`, базове значення `25%`). У процедурі `grow-fruit-bushes` отруйні кущі позначаються фіолетовим кольором (`violet`), на відміну від звичайних (`red`, `blue`, `orange`, `yellow`):
```netlogo
    sprout-fruit-bushes 1
    [
      set shape "Bush"
      ifelse random 100 < poison-bush-chance
      [
        set poisonous? true
        set color violet ; отруйні кущі мають фіолетовий колір ягід
      ]
      [
        set poisonous? false
        set color one-of [ red blue orange yellow ]
      ]
      set amount 500 + random 501
      set size 3
    ]
```

**2. Наслідки отруєння після вичерпання куща (виживання залежно від сили + тимчасове сповільнення).**  
До `foragers-own` додано `base-speed` (генетична швидкість для відновлення після одужання) та `poisoned-turns` (лічильник тактів дії отрути), а у `globals` — внутрішні параметри `poison-duration = 40` (тривалість зниження швидкості), `poison-speed-factor = 0.5` (зниження швидкості вдвічі), `poison-death-count` і `poison-death-rate`.

У процедурі `forage` при вичерпанні отруйного куща (`amount < 0`) викликається процедура `apply-poison-effect`: імовірність виживання залежить лінійно від сили здобувача (`20% + (strength / 60) * 70%`, тобто від `20%` до `90%`). У разі виживання швидкість агента знижується на `40` тактів, інакше він гине від отруєння:
```netlogo
to apply-poison-effect
  let victims foragers in-radius 0.1 with [foraging?]
  ask victims
  [
    set foraging? false
    let survive-prob 20 + (strength / 60) * 70
    ifelse random-float 100 < survive-prob
    [
      set poisoned-turns poison-duration
      set speed (base-speed * poison-speed-factor)
    ]
    [
      set poison-death-count poison-death-count + 1
      die
    ]
  ]
end
```
На початку `move-foragers` щотакту зменшується `poisoned-turns`, і після досягнення `0` відновлюється `set speed base-speed`.

**3. Додавання нового типу смертності «від отруєння» на графік `Deaths by Type`.**  
У процедурі `go` оновлено розрахунок усіх відсоткових часток смертності з урахуванням `poison-death-count`, а на графік **`Deaths by Type`** додано четверте перо **`"Poisoning"`** (фіолетовий колір, команда `plot poison-death-rate`).

<br>

### Внесені зміни у вихідну логіку моделі, на власний розсуд:

**Розпізнавання отруйних кущів завдяки інтелекту (перемикач `smart-avoid-poison?`).**  
На інтерфейс додано перемикач `smart-avoid-poison?`. Якщо він увімкнений, при наближенні до отруйного куща здобувач із імовірністю `intelligence / 60` розпізнає небезпеку й ухиляється від нього (відходить на 8 тактів), не починаючи збір отруйних ягід:
```netlogo
          let target-bush one-of fruit-bushes in-radius 1
          ifelse smart-avoid-poison? and ([poisonous?] of target-bush) and (random-float 60 < intelligence)
          [ ; розумний здобувач розпізнає отруйний кущ і оминає його
            rt 150 + random 60
            set fleeing? true
            set fleeing-turns 8
          ]
          [
            move-to target-bush
            arrive
          ]
```

![Початковий стан модифікованої моделі Fruit Wars з отруйними фіолетовими кущами](screenshots/netlogo_lab2_setup.png)

Фінальний файл моделі доступний за посиланням: [Fruit_Wars_Lab2.nlogo](src/Fruit_Wars_Lab2.nlogo).

<br>

## Обчислювальні експерименти

### 1. Вплив частки отруйних кущів (`poison-bush-chance`) та розпізнавання отрути (`smart-avoid-poison?`) на смертність і популяцію
- **Фіксовані параметри:** `initial-fruit-bushes = 40`, `initial-foragers = 40`, `collaboration-bonus = 3.0`, `bush-growth-chance = 6`, `max-age = 500`, `ticks-to-flee = 49`, `rate-of-mutation = 1.0`, `poison-duration = 40`, `T = 1500 ticks` (усереднення за 3 прогонами).
- **Змінні параметри:** `poison-bush-chance ∈ {0%, 15%, 30%, 45%, 60%}` (рівномірний крок `15%`) при `smart-avoid-poison? = false` та `true`.

#### Серія 1. Режим `smart-avoid-poison? = false`
| № | Ймовірність отруйного куща (`poison-bush-chance`) | Смертність від отруєння (`poison-death-rate`), % | Смертність від вбивств (`murder-rate`), % | Середня популяція | Середня сила (`strength`) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 0% | 0.00% | 22.87% | 108.93 | 25.34 |
| 2 | 15% | 1.53% | 22.15% | 98.27 | 21.46 |
| 3 | 30% | 2.38% | 25.24% | 94.69 | 25.84 |
| 4 | 45% | 5.09% | 20.49% | 86.57 | 26.35 |
| 5 | 60% | 5.84% | 21.74% | 80.28 | 26.92 |

![Стан моделі при poison-bush-chance = 45%, smart-avoid-poison? = false](screenshots/netlogo_lab2_poison_false.png)

#### Серія 2. Режим `smart-avoid-poison? = true`
| № | Ймовірність отруйного куща (`poison-bush-chance`) | Смертність від отруєння (`poison-death-rate`), % | Смертність від вбивств (`murder-rate`), % | Середня популяція | Середня сила (`strength`) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 0% | 0.00% | 22.62% | 100.10 | 25.34 |
| 2 | 15% | 1.89% | 24.87% | 102.61 | 23.43 |
| 3 | 30% | 3.41% | 20.41% | 86.34 | 24.38 |
| 4 | 45% | 3.66% | 19.45% | 76.17 | 26.62 |
| 5 | 60% | 5.65% | 19.00% | 75.83 | 13.01 |

![Стан моделі при poison-bush-chance = 45%, smart-avoid-poison? = true](screenshots/netlogo_lab2_poison_true.png)

#### Графіки залежностей

![Графік залежності смертності від отруєння від poison-bush-chance](screenshots/chart_01_poison_rate.png)

![Графік залежності середньої популяції від poison-bush-chance](screenshots/chart_02_poison_population.png)

#### Висновки:
1. Реалізовано всі модифікації Варіанту 13 (генерація фіолетових отруйних кущів із заданою ймовірністю `poison-bush-chance`, виживання залежно від сили `strength`, тимчасове сповільнення на `40` тактів, перо `"Poisoning"` на графіку `Deaths by Type`) та власну доробку `smart-avoid-poison?`.
2. Без розпізнавання отрути зростання `poison-bush-chance` від `0%` до `60%` із рівномірним кроком `15%` монотонно збільшує частку смертей від отруєння (`0.00% → 5.84%`) і скорочує середню популяцію на **26.3%** (`108.93 → 80.28` осіб), стимулюючи природний відбір сильніших особин (`strength`: `25.34 → 26.92`).
3. Увімкнення `smart-avoid-poison? = true` при високій токсичності середовища (`45% – 60%`) знижує смертність від отруєння (з `5.09%` до `3.66%` при `45%`) та зменшує рівень вбивств (`19.00%` проти `21.74%` при `60%`), але за рахунок обходу великої кількості кущів дещо зменшує доступну кормову базу.
