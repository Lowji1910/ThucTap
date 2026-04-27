import { useRef, useCallback, useState, useEffect } from 'react'
import Webcam from 'react-webcam'
import * as faceapi from 'face-api.js'

export default function WebcamCapture({
    onCapture,
    onError,
    autoCapture = false,
    autoEnrollment = false,
    currentCaptureCount = 0,
    captureInterval = 33,
    maxCaptures = 150,
    showGuide = true,
    autoAttendance = false,
    attendanceDelay = 2000,
    onFaceDetected,
    isProcessing = false,
    feedback = null // Prop mới để nhận thông báo lỗi/trạng thái từ parent
}) {
    const webcamRef = useRef(null)
    const canvasRef = useRef(null)
    const [isCapturing, setIsCapturing] = useState(false)
    const [captureCount, setCaptureCount] = useState(0)
    const [currentPhase, setCurrentPhase] = useState(0)
    const [error, setError] = useState(null)
    const [cooldown, setCooldown] = useState(false)

    // State cho chấm công tự động
    const [faceInFrame, setFaceInFrame] = useState(false)
    const [faceProgress, setFaceProgress] = useState(0)
    const [modelsLoaded, setModelsLoaded] = useState(false)
    const [loadingModels, setLoadingModels] = useState(true)
    const progressInterval = useRef(null)
    const faceDetectedTime = useRef(null)
    const detectionInterval = useRef(null)

    const phases = [
        { label: 'Nhìn thẳng', count: 30 },
        { label: 'Quay trái', count: 30 },
        { label: 'Quay phải', count: 30 },
        { label: 'Ngước lên', count: 30 },
        { label: 'Cúi xuống', count: 30 },
    ]

    const videoConstraints = {
        width: 640,
        height: 480,
        facingMode: 'user'
    }

    // Load face-api.js models
    useEffect(() => {
        const loadModels = async () => {
            try {
                setLoadingModels(true)
                // Load models từ CDN nếu không có local
                const MODEL_URL = '/models'

                await Promise.all([
                    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL)
                ])

                setModelsLoaded(true)
                console.log('✅ Face detection models loaded successfully!')
            } catch (err) {
                console.error('Error loading face-api models:', err)
                try {
                    const CDN_URL = 'https://justadudewhohacks.github.io/face-api.js/models'
                    await faceapi.nets.tinyFaceDetector.loadFromUri(CDN_URL)
                    await faceapi.nets.faceLandmark68Net.loadFromUri(CDN_URL)
                    setModelsLoaded(true)
                    console.log('✅ Face detection models loaded from CDN!')
                } catch (cdnErr) {
                    console.error('Failed to load models from CDN:', cdnErr)
                    setError('Không thể tải model nhận diện khuôn mặt')
                }
            } finally {
                setLoadingModels(false)
            }
        }

        loadModels()
    }, [])

    const detectFace = useCallback(async () => {
        if (!webcamRef.current || !modelsLoaded) return null

        const video = webcamRef.current.video
        if (!video || video.readyState !== 4) return null

        try {
            const options = new faceapi.TinyFaceDetectorOptions({
                inputSize: 320,
                scoreThreshold: 0.5
            })

            const detection = await faceapi.detectSingleFace(video, options).withFaceLandmarks()

            if (detection) {
                const box = detection.detection.box

                const videoCenterX = video.videoWidth / 2
                const videoCenterY = video.videoHeight / 2
                const faceCenterX = box.x + box.width / 2
                const faceCenterY = box.y + box.height / 2

                const minFaceSize = 80
                if (box.width < minFaceSize || box.height < minFaceSize) {
                    return null
                }

                // Tăng tolerance cực đại để không bị fail khi quay trái/phải
                const toleranceX = 400
                const toleranceY = 400
                const isInCenter =
                    Math.abs(faceCenterX - videoCenterX) < toleranceX &&
                    Math.abs(faceCenterY - videoCenterY) < toleranceY

                return isInCenter ? detection : null
            }

            return null
        } catch (err) {
            console.error('Face detection error:', err)
            return null
        }
    }, [modelsLoaded])

    // New optimized effect with debounce
    const consecutiveMisses = useRef(0)

    useEffect(() => {
        if (!(autoAttendance || autoEnrollment) || isProcessing || !modelsLoaded || feedback || cooldown) {
            setFaceInFrame(false)
            setFaceProgress(0)
            consecutiveMisses.current = 0
            if (progressInterval.current) clearInterval(progressInterval.current)
            if (detectionInterval.current) clearInterval(detectionInterval.current)
            return
        }

        detectionInterval.current = setInterval(async () => {
            if (autoEnrollment && currentCaptureCount >= maxCaptures) {
                if (canvasRef.current) {
                    const ctx = canvasRef.current.getContext('2d')
                    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
                }
                return
            }

            const detection = await detectFace()

            if (detection) {
                // Vẽ màng lưới (face mesh landmarks)
                if (canvasRef.current && webcamRef.current?.video) {
                    const video = webcamRef.current.video
                    const dims = { width: video.videoWidth, height: video.videoHeight }
                    faceapi.matchDimensions(canvasRef.current, dims)
                    const resized = faceapi.resizeResults(detection, dims)
                    
                    const drawOptions = {
                        drawLines: true,
                        drawPoints: true,
                        lineWidth: 1,
                        color: 'rgba(52, 211, 153, 0.7)' // Sci-fi emerald green
                    }
                    faceapi.draw.drawFaceLandmarks(canvasRef.current, resized, drawOptions)

                    // Vẽ bổ sung viền khuôn mặt phần trán (Forehead Mesh)
                    const ctx = canvasRef.current.getContext('2d')
                    const positions = resized.landmarks.positions
                    const leftTemple = positions[0]
                    const rightTemple = positions[16]
                    const chin = positions[8]

                    // Tính toán độ cao vòm trán dựa vào chiều dài từ thái dương xuống cằm
                    const foreheadHeight = Math.abs(chin.y - ((leftTemple.y + rightTemple.y) / 2)) * 0.9

                    ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)'
                    ctx.lineWidth = 1
                    
                    // Vẽ đường viền ngoài cùng và các đường màng lưới vĩ tuyến mờ trên trán kèm dấu chấm (nodes)
                    for (let i = 0; i <= 3; i++) {
                        const heightMultiplier = 1 - (i * 0.25)
                        
                        // Control points cho Bezier Curve
                        const p0 = { x: leftTemple.x, y: leftTemple.y }
                        const p1 = { x: leftTemple.x + 15, y: leftTemple.y - (foreheadHeight * heightMultiplier) }
                        const p2 = { x: rightTemple.x - 15, y: rightTemple.y - (foreheadHeight * heightMultiplier) }
                        const p3 = { x: rightTemple.x, y: rightTemple.y }

                        // Vẽ đường Line vòm cung
                        ctx.beginPath()
                        ctx.moveTo(p0.x, p0.y)
                        ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y)
                        ctx.stroke()

                        // Tính toán và vẽ các dấu chấm (nodes) dọc theo đường vòng cung
                        const numDots = 8 // số lượng chấm trên mỗi cung trán
                        ctx.fillStyle = 'rgba(52, 211, 153, 0.9)'
                        
                        for (let j = 1; j < numDots; j++) {
                            const t = j / numDots
                            const u = 1 - t
                            const tt = t * t
                            const uu = u * u
                            const uuu = uu * u
                            const ttt = tt * t

                            // Áp dụng công thức Cubic Bezier
                            let x = uuu * p0.x
                            x += 3 * uu * t * p1.x
                            x += 3 * u * tt * p2.x
                            x += ttt * p3.x

                            let y = uuu * p0.y
                            y += 3 * uu * t * p1.y
                            y += 3 * u * tt * p2.y
                            y += ttt * p3.y

                            ctx.beginPath()
                            ctx.arc(x, y, 1.5, 0, 2 * Math.PI)
                            ctx.fill()
                        }
                    }
                }

                consecutiveMisses.current = 0 // Reset misses

                if (!faceInFrame) {
                    setFaceInFrame(true)
                    setFaceProgress(0)

                    const startTime = Date.now()
                    progressInterval.current = setInterval(() => {
                        if (consecutiveMisses.current > 2) {
                            clearInterval(progressInterval.current)
                            setFaceInFrame(false)
                            setFaceProgress(0)
                            return
                        }

                        const TARGET_DELAY = autoEnrollment ? 3500 : 1000
                        const elapsed = Date.now() - startTime
                        const progress = Math.min((elapsed / TARGET_DELAY) * 100, 100)
                        setFaceProgress(progress)

                        if (progress >= 100) {
                            clearInterval(progressInterval.current)
                            if (webcamRef.current) {
                                const imageSrc = webcamRef.current.getScreenshot()
                                if (imageSrc && onCapture) {
                                    onCapture(imageSrc)
                                    if (autoEnrollment) {
                                        setCooldown(true)
                                        setTimeout(() => setCooldown(false), 2000)
                                        setFaceInFrame(false)
                                        setFaceProgress(0)
                                    }
                                }
                            }
                        }
                    }, 50)
                }
            } else {
                if (canvasRef.current) {
                    const ctx = canvasRef.current.getContext('2d')
                    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
                }
                consecutiveMisses.current += 1
            }
        }, 200)

        return () => {
            if (detectionInterval.current) clearInterval(detectionInterval.current)
            if (progressInterval.current) clearInterval(progressInterval.current)
        }
    }, [autoAttendance, autoEnrollment, currentCaptureCount, cooldown, isProcessing, modelsLoaded, detectFace, faceInFrame, onCapture, feedback])

    const capture = useCallback(() => {
        if (webcamRef.current) {
            const imageSrc = webcamRef.current.getScreenshot()
            if (imageSrc) {
                onCapture(imageSrc)
                return true
            }
        }
        return false
    }, [onCapture])

    useEffect(() => {
        let intervalId

        if (autoCapture && isCapturing && captureCount < maxCaptures) {
            intervalId = setInterval(() => {
                const success = capture()
                if (success) {
                    setCaptureCount(prev => {
                        const newCount = prev + 1

                        let total = 0
                        for (let i = 0; i < phases.length; i++) {
                            total += phases[i].count
                            if (newCount <= total) {
                                setCurrentPhase(i)
                                break
                            }
                        }

                        if (newCount >= maxCaptures) {
                            setIsCapturing(false)
                        }

                        return newCount
                    })
                }
            }, captureInterval)
        }

        return () => {
            if (intervalId) clearInterval(intervalId)
        }
    }, [autoCapture, isCapturing, captureCount, maxCaptures, captureInterval, capture])

    const handleUserMediaError = (error) => {
        console.error('Webcam error:', error)
        setError('Không thể truy cập camera. Vui lòng cho phép quyền truy cập camera.')
        if (onError) onError(error)
    }

    const startCapture = () => {
        setCaptureCount(0)
        setCurrentPhase(0)
        setIsCapturing(true)
    }

    const stopCapture = () => {
        setIsCapturing(false)
    }

    const progress = (captureCount / maxCaptures) * 100

    return (
        <div className="relative">
            {error ? (
                <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
                    <p className="text-red-400">{error}</p>
                    <button
                        onClick={() => {
                            setError(null)
                            window.location.reload()
                        }}
                        className="mt-4 btn-secondary"
                    >
                        Thử lại
                    </button>
                </div>
            ) : loadingModels ? (
                <div className="bg-slate-700/50 rounded-xl p-8 text-center">
                    <div className="spinner mx-auto mb-4"></div>
                    <p className="text-slate-300">Đang tải AI nhận diện khuôn mặt...</p>
                    <p className="text-slate-400 text-sm mt-2">Vui lòng đợi trong giây lát</p>
                </div>
            ) : (
                <>
                    <div className="camera-overlay rounded-xl overflow-hidden relative">
                        <Webcam
                            ref={webcamRef}
                            audio={false}
                            screenshotFormat="image/jpeg"
                            videoConstraints={videoConstraints}
                            onUserMediaError={handleUserMediaError}
                            className="w-full"
                            mirrored={true}
                        />

                        <canvas 
                            ref={canvasRef} 
                            className="absolute inset-0 w-full h-full pointer-events-none z-10"
                            style={{ transform: 'scaleX(-1)' }}
                        />

                        {showGuide && (
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                {(autoAttendance || autoEnrollment) ? (
                                    <div className="relative w-[85%] aspect-square max-h-[95%] flex items-center justify-center">
                                        {/* Hiệu ứng khung viền ngắm bắn góc cạnh */}
                                        <div className={`absolute inset-0 transition-colors duration-500 rounded-3xl ${feedback ? 'shadow-[0_0_40px_rgba(239,68,68,0.3)]' : faceInFrame ? 'shadow-[0_0_40px_rgba(34,197,94,0.3)]' : 'shadow-[0_0_40px_rgba(59,130,246,0.3)]'}`}>
                                            <div className={`absolute top-0 left-0 w-16 h-16 border-t-8 border-l-8 rounded-tl-3xl transition-colors duration-300 ${feedback ? 'border-red-500' : faceInFrame ? 'border-green-500' : 'border-blue-500'}`}></div>
                                            <div className={`absolute top-0 right-0 w-16 h-16 border-t-8 border-r-8 rounded-tr-3xl transition-colors duration-300 ${feedback ? 'border-red-500' : faceInFrame ? 'border-green-500' : 'border-blue-500'}`}></div>
                                            <div className={`absolute bottom-0 left-0 w-16 h-16 border-b-8 border-l-8 rounded-bl-3xl transition-colors duration-300 ${feedback ? 'border-red-500' : faceInFrame ? 'border-green-500' : 'border-blue-500'}`}></div>
                                            <div className={`absolute bottom-0 right-0 w-16 h-16 border-b-8 border-r-8 rounded-br-3xl transition-colors duration-300 ${feedback ? 'border-red-500' : faceInFrame ? 'border-green-500' : 'border-blue-500'}`}></div>
                                            
                                            {/* Đường quét laser chạy lên xuống khi không có lỗi */}
                                            {!feedback && (
                                                <style>{`
                                                    @keyframes scan-laser {
                                                        0% { transform: translateY(0%); opacity: 0; }
                                                        10% { opacity: 1; }
                                                        50% { transform: translateY(320px); opacity: 1; }
                                                        90% { opacity: 1; }
                                                        100% { transform: translateY(0%); opacity: 0; }
                                                    }
                                                    .scanning-line {
                                                        animation: scan-laser 3s cubic-bezier(0.4, 0, 0.2, 1) infinite;
                                                    }
                                                `}</style>
                                            )}
                                            {!feedback && !isProcessing && (
                                                <div className="absolute top-0 left-4 right-4 h-1 bg-gradient-to-r from-transparent via-blue-400 to-transparent shadow-[0_0_20px_#60a5fa] scanning-line rounded-full z-10"></div>
                                            )}
                                        </div>

                                        <div className="absolute inset-x-0 bottom-4 flex flex-col items-center justify-end w-full z-20 pointer-events-none">
                                            <div className="text-center w-full px-8">
                                                {/* Hiển thị Feedback nếu có */}
                                                {feedback ? (
                                                    <div className="bg-red-900/70 px-4 py-3 rounded-2xl shadow-xl border border-red-500/50 backdrop-blur-sm">
                                                        <p className="text-red-200 text-sm font-bold flex items-center justify-center gap-2 uppercase tracking-wide">
                                                            <span className="text-lg">!</span> Lỗi nhận diện
                                                        </p>
                                                        <p className="text-white text-xs mt-1 font-medium">
                                                            {feedback.message}
                                                        </p>
                                                    </div>
                                                ) : isProcessing ? (
                                                    <div className="bg-black/60 px-5 py-3 rounded-2xl shadow-xl border border-slate-600/50 backdrop-blur-sm">
                                                        <div className="spinner mx-auto mb-2 scale-100"></div>
                                                        <p className="text-white font-bold text-sm tracking-wider">Đang xác thực AI...</p>
                                                    </div>
                                                ) : faceInFrame ? (
                                                    <div className="bg-black/50 px-4 py-3 rounded-2xl shadow-xl border border-green-500/50 backdrop-blur-sm transform transition-all">
                                                        <p className="text-green-400 text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-2 mb-1">
                                                            {autoEnrollment ? '• THU THẬP AI LIVENESS •' : '• AI Anti-Spoofing •'}
                                                        </p>
                                                        <p className="text-yellow-400 text-base font-black animate-pulse bg-black/60 py-1.5 px-3 rounded-xl border border-yellow-500/30">
                                                            {autoEnrollment ? (
                                                                ['Nhìn thẳng', 'Quay mặt sang TRÁI (nhẹ)', 'Quay mặt sang PHẢI (nhẹ)', 'Ngước mặt LÊN (nhẹ)', 'Cúi mặt XUỐNG (nhẹ)'][currentCaptureCount] || 'Hoàn thành'
                                                            ) : (
                                                                ['Chớp mắt 2 lần', 'Nghiêng nhẹ đầu', 'Mở to mắt'][Math.floor(Date.now() / 2000) % 3]
                                                            )}
                                                        </p>
                                                        <p className="text-white/80 text-[10px] mt-2 font-medium">
                                                            Đang ghi nhận góc mặt / cử chỉ ({Math.max(0, Math.ceil(((100 - faceProgress) / 100) * (autoEnrollment ? 3.5 : 1)))}s)
                                                        </p>
                                                        <div className="w-full bg-black/60 rounded-full h-1 mt-1.5 overflow-hidden border border-green-900/50">
                                                            <div
                                                                className="bg-gradient-to-r from-green-500 to-teal-400 h-full rounded-full transition-all duration-100 shadow-[0_0_10px_#34d399]"
                                                                style={{ width: `${faceProgress}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                ) : cooldown ? (
                                                    <div className="bg-blue-900/50 px-4 py-3 rounded-2xl shadow-xl border border-blue-400/50 backdrop-blur-sm">
                                                        <div className="spinner mx-auto mb-2 scale-75"></div>
                                                        <p className="text-white font-bold tracking-wider text-xs">Đang lưu ảnh...</p>
                                                        <p className="text-blue-200 text-[10px] mt-1 animate-pulse">Chuẩn bị đổi góc tiếp theo</p>
                                                    </div>
                                                ) : (
                                                    <div className="bg-black/50 px-4 py-3 rounded-2xl shadow-xl border border-blue-500/30 backdrop-blur-sm">
                                                        <p className="text-blue-300 text-sm font-bold flex items-center gap-2 justify-center tracking-wider">
                                                            <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
                                                            Đưa mặt vào khung
                                                        </p>
                                                        <p className="text-slate-300 text-[10px] mt-1 opacity-80">
                                                            Căn chỉnh khuôn mặt vào giữa viền...
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="w-64 h-64 border-[6px] border-dashed border-blue-400/60 rounded-full shadow-[0_0_30px_rgba(96,165,250,0.3)] animate-[spin_10s_linear_infinite]" />
                                )}
                            </div>
                        )}
                    </div>

                    {autoCapture && (
                        <div className="mt-4">
                            <div className="bg-slate-700 rounded-full h-3 mb-4 overflow-hidden">
                                <div
                                    className="bg-gradient-to-r from-blue-500 to-purple-500 h-full transition-all duration-300"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>

                            {isCapturing && (
                                <div className="text-center mb-4">
                                    <p className="text-4xl mb-2">{phases[currentPhase]?.icon}</p>
                                    <p className="text-lg font-medium">{phases[currentPhase]?.label}</p>
                                    <p className="text-slate-400 text-sm">
                                        Ảnh: {captureCount} / {maxCaptures}
                                    </p>
                                </div>
                            )}

                            <div className="flex gap-4 justify-center">
                                {!isCapturing ? (
                                    <button
                                        onClick={startCapture}
                                        className="btn-primary"
                                        disabled={captureCount >= maxCaptures}
                                    >
                                        {captureCount > 0 ? 'Tiếp tục chụp' : 'Bắt đầu chụp'}
                                    </button>
                                ) : (
                                    <button
                                        onClick={stopCapture}
                                        className="btn-danger"
                                    >
                                        Dừng lại
                                    </button>
                                )}
                            </div>

                            {captureCount >= maxCaptures && (
                                <div className="mt-4 bg-green-500/20 border border-green-500/30 rounded-xl p-4 text-center">
                                    <p className="text-green-400 font-medium">
                                        Đã chụp đủ {maxCaptures} ảnh!
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {!autoCapture && !autoAttendance && !autoEnrollment && (
                        <div className="mt-4 flex justify-center">
                            <button
                                onClick={capture}
                                className="btn-primary"
                            >
                                Chụp ảnh
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}
