# Zeus Car — трекінг лінії на фізичній платформі (Mecanum)

Тека містить демонстраційні відео заїздів фізичної мобільної платформи **Zeus Car** (всеспрямована база з 4 меканум-колесами, 8-канальний оптичний датчик лінії та магнітометр `QMC6310`) та супровідні матеріали дослідження:

- Відео заїздів (без звуку): [VID_20261121_190429_249.mp4](VID_20261121_190429_249.mp4), [VID_20261126_164528.mp4](VID_20261126_164528.mp4)
- Матеріали дослідження: [NavCart_MAPF_Testbed_Motivation_Hypotheses.pdf](NavCart_MAPF_Testbed_Motivation_Hypotheses.pdf), [NavCart_Calibration_Follow_Up.pdf](NavCart_Calibration_Follow_Up.pdf)

## Короткий опис коду трекінгу лінії

Алгоритм слідування за лінією (прошивка Arduino/C++ платформи `zeus-car`, модулі `14_line_track.ino`, `grayscale.cpp`, `car_control.cpp`, `compass.cpp`) складається з трьох основних ланок:

1. **Розпізнавання лінії (`grayscale` + `line_track`):** 8-канальний датчик відтінків сірого (зчитується через регістр зсуву `HC165`) за таблицею бітових патернів визначає напрямок лінії (`-45°, 0°, 45°, 90°`) і бічне зміщення (`-1, 0, +1`), після чого формується результуючий вектор руху `currentAngle` із захистом від розворотів на `180°`.
2. **Фільтрація курсу (`compassReadAngle`):** показання магнітометра `QMC6310` згладжуються ковзним середнім фільтром у кільцевому буфері на `30` відліків (`AVERAGE_FILTER_SIZE = 30`) за час $O(1)$ на ітерацію.
3. **ПІД-регулятор утримання орієнтації (`carMoveFieldCentric`):** у field-centric режимі обчислюється похибка курсу відносно `originHeading` (нормалізована в `[-180°, 180°]`) та формується керуючий вплив обертання `rot` (`KP = 0.8`, `KI = 0.0`, `KD = 20.0`), який перетворюється на швидкості 4 меканум-коліс.

## Ключові функції

### 1. Обчислення вектора руху за лінією (`14_line_track.ino`)

```cpp
#define LINE_TRACK_POWER 30
#define LINE_TRACK_OFFSET_ANGLE 20

void line_track() {
  uint16_t result = gsGetAngleOffset();
  uint8_t angleType = (result >> 8) & 0xFF;
  uint8_t offsetType = result & 0xFF;
  int16_t angle = currentAngle;
  int8_t offset = 0;

  if (angleType == ANGLE_N45) angle = -45;
  else if (angleType == ANGLE_0) angle = 0;
  else if (angleType == ANGLE_45) angle = 45;
  else if (angleType == ANGLE_90) angle = 90;

  if (offsetType == OFFSET_N1) offset = -1;
  else if (offsetType == OFFSET_1) offset = 1;

  int16_t deltaAngle = currentAngle - angle;
  if (deltaAngle > 180) deltaAngle -= 360;
  else if (deltaAngle < -180) deltaAngle += 360;

  if (deltaAngle > 90) { angle -= 180; offset *= -1; }
  else if (deltaAngle < -90) { angle += 180; offset *= -1; }

  currentAngle = angle + (offset * LINE_TRACK_OFFSET_ANGLE);

  if (useMag) carMoveFieldCentric(currentAngle, LINE_TRACK_POWER, 0, false);
  else carMove(currentAngle, LINE_TRACK_POWER, 0, false);
}
```

### 2. ПІД-регулятор стабілізації курсу (`car_control.cpp`)

```cpp
#define KP (float)0.8
#define KI (float)0.0
#define KD (float)20.0

void carMoveFieldCentric(int16_t angle, int8_t power, int16_t heading, bool drift) {
  int16_t currentHeading = compassReadAngle();
  int32_t error = currentHeading - originHeading - heading;
  int32_t offset = 0;
  int8_t rot = 0;

  while (error > 180)  error -= 360;
  while (error < -180) error += 360;

  if (error > 1 || error < -1) {
    offset += KP * error + KI * errorIntegral + KD * (error - _lastError);
    rot += max(-100, min(100, offset));
    errorIntegral += error;
    _lastError = error;
  }

  angle = angle - currentHeading + originHeading;
  carMove(angle, power, rot, drift);
}
```

### 3. Ковзний середній фільтр магнітометра (`compass.cpp`)

```cpp
#define AVERAGE_FILTER true
#define AVERAGE_FILTER_SIZE 30

int16_t compassReadAngle() {
  _compass.read();
  int16_t value = compassGetAzimuth();

#if (AVERAGE_FILTER)
  filterBufferSum = filterBufferSum - filterBuffer[filterBufferIndex] + value;
  filterBuffer[filterBufferIndex] = value;
  filterBufferIndex++;
  if (filterBufferIndex >= AVERAGE_FILTER_SIZE) filterBufferIndex = 0;
  value = filterBufferSum / AVERAGE_FILTER_SIZE;
#endif

  return value;
}
```
