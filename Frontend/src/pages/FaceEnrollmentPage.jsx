import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { useAuth } from '../context/AuthContext'
import { userAPI } from '../api'
import WebcamCapture from '../components/WebcamCapture'

export default function FaceEnrollmentPage() {
    const navigate = useNavigate()
    const { updateUser } = useAuth()
    const [capturedImages, setCapturedImages] = useState([])
    const [submitting, setSubmitting] = useState(false)

    const handleCapture = useCallback((imageSrc) => {
        setCapturedImages(prev => {
            if (prev.length >= 5) return prev
            return [...prev, imageSrc]
        })
    }, [])

    const handleRemoveImage = (index) => {
        setCapturedImages(prev => prev.filter((_, i) => i !== index))
    }

    const handleSubmit = async () => {
        if (capturedImages.length < 1) {
            toast.error('Vui lòng chụp ít nhất 1 ảnh')
            return
        }

        setSubmitting(true)
        try {
            const response = await userAPI.enrollFace(capturedImages)
            toast.success(response.data.message)

            const newStatus = response.data.status || 'PENDING'

            updateUser({
                status: newStatus,
                face_registered: true
            })

            if (newStatus === 'ACTIVE') {
                navigate('/dashboard')
            } else {
                navigate('/pending')
            }
        } catch (error) {
            toast.error(error.response?.data?.detail || 'Đăng ký khuôn mặt thất bại')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="min-h-screen flex items-center justify-center p-4">
            <div className="glass-card p-8 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-5 gap-8">
                {/* Left Side: Instructions & Webcam */}
                <div className="lg:col-span-3 flex flex-col">
                    <div className="mb-6">
                        <h1 className="text-2xl font-bold mb-2">Đăng ký khuôn mặt</h1>
                        <p className="text-slate-400 text-sm">
                            Hệ thống AI nâng cao yêu cầu 5 ảnh ở các góc độ khác nhau.
                        </p>
                    </div>

                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
                        <h3 className="font-medium text-blue-400 mb-2">Hướng dẫn</h3>
                        <ul className="text-sm text-slate-300 space-y-1">
                            <li>• Giữ khuôn mặt trong khung hình</li>
                            <li>• Nhìn thẳng, quay trái, quay phải, nhìn lên/xuống</li>
                            <li>• Không đeo khẩu trang/kính râm</li>
                            <li>• <b>Chụp đủ 5 ảnh</b> để AI phân tích toàn diện</li>
                        </ul>
                    </div>

                    <div className="rounded-xl overflow-hidden shadow-lg border border-slate-700 bg-black/50">
                        {capturedImages.length < 5 ? (
                            <WebcamCapture
                                onCapture={handleCapture}
                                autoEnrollment={true}
                                currentCaptureCount={capturedImages.length}
                                maxCaptures={5}
                                showGuide={true}
                            />
                        ) : (
                            <div className="aspect-video flex items-center justify-center bg-green-500/10 text-green-400 flex-col gap-2">
                                <div className="text-4xl">✓</div>
                                <p>Đã chụp đủ 5 ảnh</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Side: Gallery & Actions */}
                <div className="lg:col-span-2 flex flex-col">
                    <h3 className="font-medium text-white mb-4 uppercase tracking-wider text-sm flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
                        Tiến độ thu thập ({capturedImages.length}/5)
                    </h3>

                    <div className="flex-1 flex flex-col gap-3 content-start">
                        {[
                            { title: 'Nhìn thẳng', desc: 'Nhìn trực diện camera', icon: '👤' },
                            { title: 'Quay mặt sang trái', desc: 'Quay nhẹ mặt sang trái', icon: '⬅️' },
                            { title: 'Quay mặt sang phải', desc: 'Quay nhẹ mặt sang phải', icon: '➡️' },
                            { title: 'Ngước mặt lên', desc: 'Ngước nhẹ cằm lên', icon: '⬆️' },
                            { title: 'Cúi mặt xuống', desc: 'Thu nhẹ cằm xuống', icon: '⬇️' },
                        ].map((step, index) => {
                            const isCompleted = index < capturedImages.length
                            const isCurrent = index === capturedImages.length

                            return (
                                <div
                                    key={index}
                                    className={`p-4 rounded-xl border flex items-center gap-4 transition-all duration-300 ${
                                        isCompleted
                                            ? 'border-green-500/50 bg-green-500/10 shadow-[0_0_15px_rgba(34,197,94,0.1)]'
                                            : isCurrent
                                            ? 'border-blue-500 bg-blue-500/20 shadow-[0_0_15px_rgba(59,130,246,0.2)] transform scale-[1.02]'
                                            : 'border-slate-700/50 bg-slate-800/30 opacity-60'
                                    }`}
                                >
                                    <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-lg border ${
                                        isCompleted ? 'bg-green-500/20 text-green-400 border-green-500' 
                                        : isCurrent ? 'bg-blue-500 text-white border-blue-400 animate-pulse' 
                                        : 'bg-slate-700 text-slate-400 border-slate-600'
                                    }`}>
                                        {isCompleted ? '✓' : step.icon}
                                    </div>
                                    
                                    <div className="flex-1 min-w-0">
                                        <h4 className={`font-bold text-sm truncate ${isCompleted ? 'text-green-400' : isCurrent ? 'text-blue-300' : 'text-slate-400'}`}>
                                            {step.title}
                                        </h4>
                                        <p className="text-slate-400 text-xs truncate">{step.desc}</p>
                                    </div>
                                    
                                    <div className="shrink-0 flex items-center gap-2">
                                        {isCompleted ? (
                                            <div className="text-green-400 font-bold bg-green-400/10 border border-green-500/30 px-2 py-1 rounded text-[10px] uppercase tracking-wider">
                                                Đã thu thập
                                            </div>
                                        ) : isCurrent ? (
                                            <div className="text-blue-300 font-bold bg-blue-500/20 border border-blue-500/30 px-2 py-1 rounded text-[10px] uppercase tracking-wider flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-ping"></span>
                                                Sẵn sàng
                                            </div>
                                        ) : (
                                            <div className="text-slate-500 font-bold bg-slate-800 px-2 py-1 rounded text-[10px] uppercase tracking-wider border border-slate-700">
                                                Chờ đợi
                                            </div>
                                        )}
                                        {isCompleted && (
                                            <button
                                                onClick={() => handleRemoveImage(index)}
                                                className="p-1 bg-red-500/20 hover:bg-red-500 rounded text-red-400 hover:text-white transition-colors"
                                                title="Xóa và chụp lại góc này"
                                            >
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                                </svg>
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>

                    <div className="mt-6 pt-6 border-t border-slate-700">
                        <button
                            onClick={handleSubmit}
                            disabled={capturedImages.length === 0 || submitting}
                            className="w-full btn-primary py-3 text-lg"
                        >
                            {submitting ? 'Đang xử lý...' : `Hoàn tất đăng ký (${capturedImages.length} ảnh)`}
                        </button>
                        {capturedImages.length > 0 && capturedImages.length < 5 && (
                            <p className="text-center text-yellow-500 text-sm mt-2">
                                Khuyên dùng đủ 5 ảnh để AI nhận diện chuẩn xác nhất
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
