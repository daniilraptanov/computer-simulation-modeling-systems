## Комп'ютерні системи імітаційного моделювання
## СПм-25-1, **Раптанов Данііл Андрійович**
### Лабораторна робота №**3**. Використання засобів обчислювального інтелекту для оптимізації імітаційних моделей

<br>

### Варіант 12, модель у середовищі NetLogo:
[Muscle Development](http://www.netlogoweb.org/launch#http://www.netlogoweb.org/assets/modelslib/Sample%20Models/Biology/Muscle%20Development.nlogo)

<br>

### Постановка задачі оптимізації (BehaviorSearch 1.00):
- **Цільова функція (Measure):** `muscle-mass` (максимізація сумарної м'язової маси на кроці `T = 300`, `AT_FINAL_STEP`, `MEAN` по 2 реплікаціях, повторна перевірка найкращих рішень — 3 реплікації).
- **Простір пошуку (Search Space):**
  - `lift? = true` (фіксовано)
  - `%-slow-twitch-fibers = 50` (фіксовано)
  - `intensity`: `[50 2 100]`
  - `hours-of-sleep`: `[2 0.5 12]`
  - `days-between-workouts`: `[1 1 30]`
- **Методи пошуку:**
  - **`StandardGA`** ([muscle_GA.bsearch](src/muscle_GA.bsearch)): `population-size = 10`, `crossover-rate = 0.7`, `mutation-rate = 0.05`, `population-model = generational`, `tournament-size = 3`, кодування `GrayBinaryChromosome`, кешування фітнесу `Use fitness caching = true`, ліміт оцінок `evaluationLimit = 90`, повторна перевірка `BestChecking replicates = 3`.
  - **`RandomSearch`** ([muscle_RS.bsearch](src/muscle_RS.bsearch)): випадковий пошук на тому ж просторі параметрів (`evaluationLimit = 90`, `BestChecking replicates = 3`).

![Налаштування простору пошуку, цільової функції та генетичного алгоритму StandardGA у BehaviorSearch 1.00](screenshots/bsearch_ga_settings.png)

### Порівняння результатів оптимізації:

| Метод пошуку | intensity | hours-of-sleep | days-between-workouts | Best fitness (пошук) | Rechecked (3 репл.) | Верифікація NetLogo Web |
|---|---|---|---|---|---|---|
| **StandardGA** | 72% | 3 год | 13 дн. | **3257.89** (32.58) | **3225.23** (32.25) | 3265.61 (32.66) |
| **RandomSearch (finalCheckedBest)** | 94% | 3.5 год | 25 дн. | 3009.33 (30.09) | 3169.03 (31.69) | 3054.95 (30.55) |
| **RandomSearch (пік пошуку, eval 54)** | 100% | 9 год | 6 дн. | 3183.46 (31.83) | 3167.78 (31.68) | — |

![Порівняння збіжності StandardGA та RandomSearch у BehaviorSearch](screenshots/chart_bsearch_muscle.png)

### Історія покращення рішень StandardGA ([results_GA.bestHistory.csv](results/results_GA.bestHistory.csv)):

| Evaluation | intensity | hours-of-sleep | days-between-workouts | Best-so-far | Rechecked |
|---|---|---|---|---|---|
| 2 | 84% | 10.5 год | 16 дн. | 1465.01 (14.65) | 1458.46 (14.58) |
| 8 | 66% | 5 год | 14 дн. | 1623.13 (16.23) | 1584.40 (15.84) |
| 12 | 80% | 5.5 год | 10 дн. | 2281.64 (22.82) | 2349.07 (23.49) |
| 20 | 56% | 3 год | 6 дн. | 2589.36 (25.89) | 2511.63 (25.12) |
| 36 | 80% | 4 год | 13 дн. | 3086.69 (30.87) | 3145.65 (31.46) |
| 48 | 80% | 4 год | 12 дн. | 3168.85 (31.69) | 3171.16 (31.71) |
| 66 | 82% | 4 год | 12 дн. | 3203.38 (32.03) | 3167.33 (31.67) |
| 92 | 72% | 3 год | 13 дн. | 3257.89 (32.58) | 3225.23 (32.25) |

### Історія покращення рішень RandomSearch ([results_RS.bestHistory.csv](results/results_RS.bestHistory.csv)):

| Evaluation | intensity | hours-of-sleep | days-between-workouts | Best-so-far | Rechecked |
|---|---|---|---|---|---|
| 2 | 64% | 7.5 год | 21 дн. | 1373.59 (13.74) | 1391.39 (13.91) |
| 4 | 94% | 7.5 год | 25 дн. | 1580.63 (15.81) | 1525.66 (15.26) |
| 8 | 76% | 2.5 год | 16 дн. | 2773.42 (27.73) | 2747.55 (27.48) |
| 14 | 94% | 3.5 год | 25 дн. | 3009.33 (30.09) | 3169.03 (31.69) |
| 34 | 84% | 4 год | 15 дн. | 3100.22 (31.00) | 3098.53 (30.99) |
| 54 | 100% | 9 год | 6 дн. | 3183.46 (31.83) | 3167.78 (31.68) |

### Верифікація знайдених оптимумів у NetLogo Web:
![Верифікація оптимального режиму StandardGA у NetLogo Web](screenshots/netlogo_verify_GA.png)

![Верифікація режиму RandomSearch у NetLogo Web](screenshots/netlogo_verify_RS.png)

### Конфігурація експерименту ([muscle_GA.bsearch](src/muscle_GA.bsearch)):
```xml
<?xml version="1.0" encoding="us-ascii"?>
<!DOCTYPE search SYSTEM "behaviorsearch.dtd">
<search>
<bsearchVersionNumber>1.00</bsearchVersionNumber>
<modelInfo>
<modelFile>/home/pi/tools/NetLogo-6.4.0-64/models/Sample Models/Biology/Muscle Development.nlogo</modelFile>
<modelSetupCommands>setup</modelSetupCommands>
<modelStepCommands>go</modelStepCommands>
<modelStopCondition/>
<modelStepLimit>300</modelStepLimit>
<modelMetricReporter>muscle-mass</modelMetricReporter>
<modelMeasureIf>true</modelMeasureIf>
</modelInfo>
<fitnessInfo>
<fitnessMinimized>false</fitnessMinimized>
<fitnessCollecting>AT_FINAL_STEP</fitnessCollecting>
<fitnessSamplingReplications>2</fitnessSamplingReplications>
<fitnessCombineReplications>MEAN</fitnessCombineReplications>
</fitnessInfo>
<searchSpace>
<paramSpec>["lift?" true]</paramSpec>
<paramSpec>["%-slow-twitch-fibers" 50]</paramSpec>
<paramSpec>["intensity" [50 2 100]]</paramSpec>
<paramSpec>["hours-of-sleep" [2 0.5 12]]</paramSpec>
<paramSpec>["days-between-workouts" [1 1 30]]</paramSpec>
</searchSpace>
<searchMethod type="StandardGA">
<searchMethodParameter name="mutation-rate" value="0.05"/>
<searchMethodParameter name="population-size" value="10"/>
<searchMethodParameter name="crossover-rate" value="0.7"/>
<searchMethodParameter name="population-model" value="generational"/>
<searchMethodParameter name="tournament-size" value="3"/>
</searchMethod>
<chromosomeRepresentation type="GrayBinaryChromosome"/>
<caching>true</caching>
<evaluationLimit>90</evaluationLimit>
<bestCheckingNumReplications>3</bestCheckingNumReplications>
</search>
```

### Висновки:
У ході виконання лабораторної роботи №3 (варіант №12) за допомогою **BehaviorSearch 1.00** розв'язано задачу максимізації м'язової маси (`muscle-mass`) у моделі **Muscle Development**. Генетичний алгоритм `StandardGA` перевершив випадковий пошук `RandomSearch` як за піковим значенням цільової функції (`3257.89` проти `3183.46`, або `+2.3%`, і `+8.3%` відносно відібраного `3009.33`), так і за незалежною перевіркою (`3225.23` проти `3169.03`). Цікавим аналітичним результатом роботи оптимізатора стало виявлення двох різних зон високої гіпертрофії: класичної фізіологічної (`intensity = 100%`, `sleep = 9 год`, `days = 6`, маса `3183.46`) та специфічної для рівнянь моделі зони збереження анаболічного фону (`intensity = 72%`, `sleep = 3 год`, `days = 13`, маса `3257.89`), що наочно демонструє здатність еволюційного пошуку виявляти неочевидні властивості імітаційних моделей.
