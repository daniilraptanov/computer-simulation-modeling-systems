## Комп'ютерні системи імітаційного моделювання
## СПм-25-1, **Раптанов Данііл Андрійович**
### Лабораторна робота №**3**. Використання засобів обчислювального інтелекту для оптимізації імітаційних моделей

<br>

### Варіант 13, модель у середовищі NetLogo:
[Fruit Wars](http://www.netlogoweb.org/launch#http://www.netlogoweb.org/assets/modelslib/Sample%20Models/Social%20Science/Economics/Fruit%20Wars.nlogo)

<br>

#### Короткий опис моделі та задачі оптимізації:
Базова модель **Fruit Wars** (детально описана у ЛР №1) імітує конкуренцію та кооперацію здобувачів за фруктові кущі. Метою оптимізації є **мінімізація частки смертності від вбивств** (`murder-rate`, вираз взято безпосередньо з пера `"Murders"` графіка `Deaths by Type`) шляхом підбору чотирьох ключових динамічних параметрів у середовищі **BehaviorSearch**.

### Налаштування середовища BehaviorSearch:

**Обрана модель:**
```
models/Sample Models/Social Science/Economics/Fruit Wars.nlogo (NetLogo 6.4.0)
```

**Простір пошуку (вкладка Model — 9000 комбінацій):**
```
["initial-fruit-bushes" 40]
["initial-foragers" 40]
["max-age" 500]
["show-energy?" false]
["visualization" "Reactive Aggression"]
["collaboration-bonus" [0.5 0.5 5.0]]
["bush-growth-chance" [4 2 20]]
["ticks-to-flee" [10 10 100]]
["rate-of-mutation" [0.5 0.5 5.0]]
```
- **Setup:** `setup` | **Step:** `go` | **Stop if:** `not any? foragers` | **Step limit:** `1000`
- **Measure:** `murder-rate` | **Measure if:** `true`

**Цільова функція (вкладка Search Objective):**
- **Goal:** `Minimize Fitness` (мінімізація `murder-rate`, %)
- **Collected measure:** `AT_FINAL_STEP`
- **Replicates:** `3` (`MEAN`), **Best-checking replications:** `5`

**Алгоритми пошуку (вкладка Search Algorithm):**
- **Evaluation limit:** `150`, **Encoding:** `GrayBinaryChromosome`, **Caching:** `true`
- **StandardGA** ([fruit_wars_GA.bsearch](src/fruit_wars_GA.bsearch)): `population-size = 15`, `crossover-rate = 0.7`, `mutation-rate = 0.05`, `population-model = generational`, `tournament-size = 3`.
- **RandomSearch** ([fruit_wars_RS.bsearch](src/fruit_wars_RS.bsearch)): випадковий пошук.

<br>

### Результати використання BehaviorSearch:

| Алгоритм | Найкращі параметри (`collab` / `bush-growth` / `ticks-to-flee` / `mutation`) | Оцінка при пошуку (3 прог.), % | Перевірочна оцінка (5 прог.), % | Час виконання, с |
| :---: | :---: | :---: | :---: | :---: |
| **StandardGA** | `1.5` / `4` / `70` / `2.5` | `15.13%` | `17.08%` | `428.0` |
| **RandomSearch** | `0.5` / `4` / `60` / `5.0` | `13.46%` | `14.89%` | `594.1` |

![Графік збіжності BehaviorSearch (Fruit Wars): мінімізація murder-rate](screenshots/bsearch_convergence_GA_vs_RS.png)

**Аналіз порівняння алгоритмів:**
1. Обидва алгоритми незалежно знайшли спільну фізичну область мінімуму насильства: мінімальну інтенсивність росту кущів (`bush-growth-chance = 4`, що обмежує перенаселення навколо кущів), тривалий час втечі (`ticks-to-flee = 60 – 70`, завдяки чому жертви залякування надовго уникають повторних сутичок), помірний `collaboration-bonus` (`0.5 – 1.5`) і підвищену мутацію (`2.5 – 5.0`).
2. `StandardGA` на ранньому етапі збігався значно швидше — уже на 12-й оцінці знизив `murder-rate` до `16.06%`, а на 51-й до `15.13%` (випереджаючи `RandomSearch` протягом перших 98 оцінок) і виконався на **28% швидше** за часом (`428 с` проти `594 с`) завдяки кешуванню й фокусуванню в менш щільній області.
3. За невеликого ліміту в 150 оцінок на великому шумному просторі (9000 комбінацій) випадковий пошук на 99-й оцінці знайшов ще нижчу локальну точку (`13.46%`, перевірка `14.89%` проти `17.08%` у ГА), що ілюструє класичний компроміс між дослідженням (`exploration`) та експлуатацією (`exploitation`) при обмеженому числі поколінь ГА.

<br>

### Перевірка знайдених параметрів у середовищі NetLogo:
- **Параметри `StandardGA` (`1.5 / 4 / 70 / 2.5`, `T = 1000`):** контрольний прогін показав `murder-rate = 24.89%`, `average-population = 67.4`.
- **Параметри `RandomSearch` (`0.5 / 4 / 60 / 5.0`, `T = 1000`):** контрольний прогін показав `murder-rate = 15.64%`, `average-population = 57.1`.

![Перевірка параметрів StandardGA у NetLogo (Fruit Wars)](screenshots/netlogo_verify_GA.png)

![Перевірка параметрів RandomSearch у NetLogo (Fruit Wars)](screenshots/netlogo_verify_RS.png)

### Висновки:
1. У середовищі BehaviorSearch (NetLogo 6.4.0) вирішено задачу мінімізації смертності від вбивств (`murder-rate`) моделі `Fruit Wars` у чотиривимірному просторі з 9000 комбінацій параметрів.
2. Обидва методи знизили `murder-rate` із типових `23 – 30%` (отриманих у ЛР №1) до `14.89% – 17.08%` (за 5-кратною перевіркою), виявивши ключову роль помірного росту кущів (`bush-growth-chance = 4`) та збільшеного часу втечі (`ticks-to-flee = 60 – 70`).
3. `StandardGA` забезпечив швидшу початкову збіжність і на 28% менший час розрахунку (`428 с` проти `594 с`), тоді як `RandomSearch` за ліміту 150 оцінок отримав дещо нижчий мінімум завдяки ширшому випадковому охопленню простору.
