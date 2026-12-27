-- КСІМ, Лабораторна робота №4 (CoppeliaSim Edu 4.10.0)
-- Варіант 12 (завдання 2): Pioneer P3DX — рух за лінією за трьома
-- оптичними датчиками (адаптація LineFollowingBubbleRob) із захистом від перешкод.

sim = require('sim')

local function isHeadless()
    local ok, val = pcall(sim.getBoolProperty, sim.handle_app, 'headlessMode')
    if ok and val ~= nil then
        return val
    end
    local ok2, val2 = pcall(sim.getInt32Param, sim.intparam_headless)
    return ok2 and (val2 ~= 0)
end

local function hasSavedFloatingView(camHandle)
    local ok, flag = pcall(sim.getStringProperty, camHandle, 'customData.hasFloatingView')
    return ok and flag == '1'
end

function sysCall_init()
    robot = sim.getObject('..')
    motorLeft = sim.getObject('../leftMotor')
    motorRight = sim.getObject('../rightMotor')

    -- Три ортографічні датчики лінії під передньою кромкою корпусу
    floorSensorHandles = {
        sim.getObject('../LeftSensor'),
        sim.getObject('../MiddleSensor'),
        sim.getObject('../RightSensor'),
    }

    -- Обмежуємо рендер датчиків лінії лише підлогою та трасою (виключаємо зайву геометрію корпусу й стін)
    local lineView = sim.createCollection(0)
    local okFloor, floorObj = pcall(sim.getObject, '/Floor')
    local okTrack, trackObj = pcall(sim.getObject, '/LineTrack')
    if okFloor and floorObj and floorObj >= 0 then
        sim.addItemToCollection(lineView, sim.handle_tree, floorObj, 0)
    end
    if okTrack and trackObj and trackObj >= 0 then
        sim.addItemToCollection(lineView, sim.handle_single, trackObj, 0)
    end
    if (okFloor and floorObj and floorObj >= 0) or (okTrack and trackObj and trackObj >= 0) then
        for i = 1, 3 do
            sim.setObjectInt32Param(floorSensorHandles[i], sim.visionintparam_entity_to_render, lineView)
            pcall(sim.setExplicitHandling, floorSensorHandles[i], 1)
        end
    end
    sensorStepCounter = 0
    cachedReading = {false, true, false}

    -- Ультразвукові датчики для контролю безпеки поблизу перешкод
    local obstacles = sim.createCollection(0)
    sim.addItemToCollection(obstacles, sim.handle_all, -1, 0)
    sim.addItemToCollection(obstacles, sim.handle_tree, robot, 1)

    usensors = {}
    for i = 1, 16 do
        usensors[i] = sim.getObject('../ultrasonicSensor', {index = i - 1})
        sim.setObjectInt32Param(usensors[i], sim.proxintparam_entity_to_detect, obstacles)
    end

    -- Параметри контролера слідування за лінією (налаштовані під габарити Pioneer P3DX)
    vBase = 2.8
    lineThreshold = 0.45
    lastDir = -1 -- останній напрямок корекції (-1 = ліворуч, +1 = праворуч)

    -- Параметри захисного обходу перешкод (активується лише при близькій перешкоді < 0.35 м)
    safeNoDetectDist = 0.35
    safeMaxDetectDist = 0.16
    braitenbergL = {-0.2, -0.4, -0.6, -0.8, -1.0, -1.2, -1.4, -1.6}
    braitenbergR = {-1.6, -1.4, -1.2, -1.0, -0.8, -0.6, -0.4, -0.2}

    -- Додаткове розширення: тонка бірюзова лінія фактичної траєкторії для візуальної перевірки точності
    traceZ = 0.025
    traceStepMin = 0.02
    robotTrace = sim.addDrawingObject(
        sim.drawing_linestrip + sim.drawing_cyclic,
        2,
        0,
        -1,
        3500,
        {0.0, 0.78, 1.0}
    )

    local p0 = sim.getObjectPosition(robot)
    lastTracePos = {p0[1], p0[2]}
    lastPos = {p0[1], p0[2]}
    sim.addDrawingObjectItem(robotTrace, {p0[1], p0[2], traceZ})

    totalDistance = 0.0
    lastVLeft = vBase
    lastVRight = vBase
    lastIntensities = {1.0, 0.1, 1.0}
    lastDetections = {0, 1, 0}
    minFrontDist = safeNoDetectDist

    -- Резервне створення Floating view у GUI, якщо сцену зібрано у headless-режимі
    runtimeFloatingView = -1
    if not isHeadless() then
        local okCam, robotCam = pcall(sim.getObject, '../RobotCamera')
        if okCam and robotCam and robotCam >= 0 and not hasSavedFloatingView(robotCam) then
            local okView, view = pcall(sim.floatingViewAdd, 0.82, 0.78, 0.34, 0.36, 0)
            if okView and view and view >= 0 then
                pcall(sim.adjustView, view, robotCam, 64)
                runtimeFloatingView = view
            end
        end
    end
end

function sysCall_sensing()
    local p = sim.getObjectPosition(robot)

    -- Накопичення пройденого шляху
    local stepDx = p[1] - lastPos[1]
    local stepDy = p[2] - lastPos[2]
    totalDistance = totalDistance + math.sqrt(stepDx * stepDx + stepDy * stepDy)
    lastPos = {p[1], p[2]}

    -- Оновлення сліду фактичної траєкторії
    local dx = p[1] - lastTracePos[1]
    local dy = p[2] - lastTracePos[2]
    if (dx * dx + dy * dy) >= (traceStepMin * traceStepMin) then
        sim.addDrawingObjectItem(robotTrace, {p[1], p[2], traceZ})
        lastTracePos = {p[1], p[2]}
    end

    -- Публікація телеметрії для зовнішнього логера
    sim.setStringSignal(
        'var12_telemetry',
        string.format(
            '%.6f,%.6f,%.4f,%.4f,%.4f,%d,%d,%d,%.6f,%.6f',
            lastVLeft,
            lastVRight,
            lastIntensities[1],
            lastIntensities[2],
            lastIntensities[3],
            lastDetections[1],
            lastDetections[2],
            lastDetections[3],
            totalDistance,
            minFrontDist
        )
    )
end

function sysCall_actuation()
    -- 1. Зчитування трьох оптичних датчиків лінії з частотою 10 Гц (кожний 2-й крок фізики = 0.1 с)
    --    data[11] — середня інтенсивність зображення (0..1)
    sensorStepCounter = sensorStepCounter + 1
    if (sensorStepCounter % 2) == 1 then
        for i = 1, 3 do
            local result, data = sim.handleVisionSensor(floorSensorHandles[i])
            if result >= 0 and data and data[11] then
                lastIntensities[i] = data[11]
                cachedReading[i] = (data[11] < lineThreshold)
            else
                local r2, d2 = sim.readVisionSensor(floorSensorHandles[i])
                if r2 >= 0 and d2 and d2[11] then
                    lastIntensities[i] = d2[11]
                    cachedReading[i] = (d2[11] < lineThreshold)
                else
                    lastIntensities[i] = 1.0
                    cachedReading[i] = false
                end
            end
            lastDetections[i] = cachedReading[i] and 1 or 0
        end
    end
    local sensorReading = cachedReading

    -- 2. Обчислення диференціальних швидкостей коліс для утримання лінії
    local leftOn = sensorReading[1]
    local midOn = sensorReading[2]
    local rightOn = sensorReading[3]

    local vLeft = vBase
    local vRight = vBase

    if midOn and not leftOn and not rightOn then
        -- Робот точно по центру лінії
        vLeft = vBase
        vRight = vBase
    elseif leftOn and midOn and not rightOn then
        -- Помірне зміщення вправо -> плавна корекція ліворуч
        vLeft = 0.35 * vBase
        vRight = vBase
        lastDir = -1
    elseif leftOn and not midOn and not rightOn then
        -- Значне зміщення вправо -> різкий поворот ліворуч
        vLeft = -0.25 * vBase
        vRight = 1.05 * vBase
        lastDir = -1
    elseif rightOn and midOn and not leftOn then
        -- Помірне зміщення вліво -> плавна корекція праворуч
        vLeft = vBase
        vRight = 0.35 * vBase
        lastDir = 1
    elseif rightOn and not midOn and not leftOn then
        -- Значне зміщення вліво -> різкий поворот праворуч
        vLeft = 1.05 * vBase
        vRight = -0.25 * vBase
        lastDir = 1
    elseif leftOn and midOn and rightOn then
        -- Усі три датчики на темній ділянці -> рух уперед зі зниженою швидкістю
        vLeft = 0.80 * vBase
        vRight = 0.80 * vBase
    elseif leftOn and rightOn and not midOn then
        vLeft = 0.70 * vBase
        vRight = 0.70 * vBase
    else
        -- Короткочасна втрата лінії -> відновлення у напрямку останнього відхилення
        if lastDir < 0 then
            vLeft = -0.20 * vBase
            vRight = 0.85 * vBase
        else
            vLeft = 0.85 * vBase
            vRight = -0.20 * vBase
        end
    end

    -- 3. Перевірка передніх ультразвукових датчиків (безпека щодо перешкод)
    local curMinDist = safeNoDetectDist
    local obstacleNear = false
    local detect = {0, 0, 0, 0, 0, 0, 0, 0}

    for i = 1, 8 do
        local res, dist = sim.readProximitySensor(usensors[i])
        if (res > 0) and (dist < safeNoDetectDist) then
            obstacleNear = true
            if dist < curMinDist then
                curMinDist = dist
            end
            local clamped = dist < safeMaxDetectDist and safeMaxDetectDist or dist
            detect[i] = 1.0 - ((clamped - safeMaxDetectDist) / (safeNoDetectDist - safeMaxDetectDist))
        end
    end

    minFrontDist = curMinDist

    if obstacleNear then
        for i = 1, 8 do
            vLeft = vLeft + braitenbergL[i] * detect[i]
            vRight = vRight + braitenbergR[i] * detect[i]
        end
    end

    -- Обмеження швидкостей коліс
    if vLeft > 3.0 then vLeft = 3.0 elseif vLeft < -2.5 then vLeft = -2.5 end
    if vRight > 3.0 then vRight = 3.0 elseif vRight < -2.5 then vRight = -2.5 end

    lastVLeft = vLeft
    lastVRight = vRight

    sim.setJointTargetVelocity(motorLeft, vLeft)
    sim.setJointTargetVelocity(motorRight, vRight)
end

function sysCall_cleanup()
    if runtimeFloatingView and runtimeFloatingView >= 0 then
        pcall(sim.floatingViewRemove, runtimeFloatingView)
        runtimeFloatingView = -1
    end
end
