-- КСІМ, Лабораторна робота №4 (CoppeliaSim Edu 4.10.0)
-- Варіант 13 (завдання 3): Pioneer P3DX — обхід перешкод (Брайтенберг)
-- та трасування траєкторії руху з маркерами маневрів ухилення.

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

    -- Колекція перешкод: усі об'єкти сцени, крім самого робота та його вузлів
    local obstacles = sim.createCollection(0)
    sim.addItemToCollection(obstacles, sim.handle_all, -1, 0)
    sim.addItemToCollection(obstacles, sim.handle_tree, robot, 1)

    usensors = {}
    for i = 1, 16 do
        usensors[i] = sim.getObject('../ultrasonicSensor', {index = i - 1})
        sim.setObjectInt32Param(usensors[i], sim.proxintparam_entity_to_detect, obstacles)
    end

    -- Параметри алгоритму Брайтенберга
    noDetectionDist = 0.55
    maxDetectionDist = 0.22
    v0 = 2.5
    detect = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}
    braitenbergL = {-0.2, -0.4, -0.6, -0.8, -1.0, -1.2, -1.4, -1.6, 0, 0, 0, 0, 0, 0, 0, 0}
    braitenbergR = {-1.6, -1.4, -1.2, -1.0, -0.8, -0.6, -0.4, -0.2, 0, 0, 0, 0, 0, 0, 0, 0}

    -- Трасування руху робота (завдання 3): яскравий слід трохи вище підлоги (z = 0.025 м)
    traceZ = 0.025
    traceStepMin = 0.02
    robotTrace = sim.addDrawingObject(
        sim.drawing_linestrip + sim.drawing_cyclic,
        3,
        0,
        -1,
        3000,
        {1.0, 0.78, 0.0}
    )

    -- Додаткове розширення: червоні маркери точок початку маневру обходу перешкод
    avoidMarkers = sim.addDrawingObject(
        sim.drawing_spherepts,
        0.045,
        0,
        -1,
        200,
        {0.92, 0.16, 0.16}
    )

    local p0 = sim.getObjectPosition(robot)
    lastTracePos = {p0[1], p0[2]}
    lastPos = {p0[1], p0[2]}
    sim.addDrawingObjectItem(robotTrace, {p0[1], p0[2], traceZ})

    totalDistance = 0.0
    avoidCount = 0
    lastAvoidTime = -10.0
    inAvoidance = false
    minFrontDist = noDetectionDist
    lastVLeft = v0
    lastVRight = v0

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
    local t = sim.getSimulationTime()

    -- Накопичення пройденого шляху
    local stepDx = p[1] - lastPos[1]
    local stepDy = p[2] - lastPos[2]
    totalDistance = totalDistance + math.sqrt(stepDx * stepDx + stepDy * stepDy)
    lastPos = {p[1], p[2]}

    -- Додавання нової точки до сліду траєкторії при зміщенні >= 2 см
    local dx = p[1] - lastTracePos[1]
    local dy = p[2] - lastTracePos[2]
    if (dx * dx + dy * dy) >= (traceStepMin * traceStepMin) then
        sim.addDrawingObjectItem(robotTrace, {p[1], p[2], traceZ})
        lastTracePos = {p[1], p[2]}
    end

    -- Фіксація точок початку маневру обходу перешкоди
    if inAvoidance and (t - lastAvoidTime) >= 1.5 then
        avoidCount = avoidCount + 1
        lastAvoidTime = t
        sim.addDrawingObjectItem(avoidMarkers, {p[1], p[2], 0.045})
    end

    -- Публікація телеметрії для зовнішнього логера (не впливає на автономну роботу в GUI)
    sim.setStringSignal(
        'var13_telemetry',
        string.format('%.6f,%.6f,%.6f,%.6f,%d', lastVLeft, lastVRight, minFrontDist, totalDistance, avoidCount)
    )
end

function sysCall_actuation()
    local curMinDist = noDetectionDist
    local maxDetect = 0.0

    for i = 1, 16 do
        local res, dist = sim.readProximitySensor(usensors[i])
        if (res > 0) and (dist < noDetectionDist) then
            if i <= 8 and dist < curMinDist then
                curMinDist = dist
            end
            local clamped = dist < maxDetectionDist and maxDetectionDist or dist
            local val = 1.0 - ((clamped - maxDetectionDist) / (noDetectionDist - maxDetectionDist))
            detect[i] = val
            if i <= 8 and val > maxDetect then
                maxDetect = val
            end
        else
            detect[i] = 0.0
        end
    end

    minFrontDist = curMinDist
    inAvoidance = (maxDetect > 0.15)

    local vLeft = v0
    local vRight = v0

    for i = 1, 16 do
        vLeft = vLeft + braitenbergL[i] * detect[i]
        vRight = vRight + braitenbergR[i] * detect[i]
    end

    -- Запобігання симетричному зависанню при перпендикулярному наближенні до стіни
    if maxDetect > 0.45 and math.abs(vLeft - vRight) < 0.25 then
        vLeft = vLeft - 0.85
        vRight = vRight + 0.65
    end

    -- Обмеження кутових швидкостей коліс у фізично реалістичних межах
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
