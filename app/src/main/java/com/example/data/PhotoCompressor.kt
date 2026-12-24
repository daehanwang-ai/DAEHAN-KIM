package com.example.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

data class CompressedPhoto(
    val base64: String,
    val width: Int,
    val height: Int,
    val mime: String = "image/jpeg"
)

object PhotoCompressor {
    const val MAX_DIMENSION_PX = 1280
    /** Menús y carteles: más resolución para que el texto se lea al ampliar. */
    const val MAX_POST_DIMENSION_PX = 1920
    const val MAX_BASE64_LENGTH = 880_000

    fun compressFromUri(
        context: Context,
        uri: Uri,
        maxDimensionPx: Int = MAX_DIMENSION_PX
    ): Result<CompressedPhoto> {
        return try {
            val resolver = context.contentResolver

            // 1. Read image bounds without decoding full bitmap into RAM
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            resolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, bounds)
            } ?: return Result.failure(IllegalArgumentException("No se pudo abrir la imagen seleccionada."))

            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                return Result.failure(IllegalArgumentException("Formato de imagen no válido."))
            }

            // 2. Compute subsampling factor to stay close to maxDimensionPx
            var sampleSize = 1
            while (max(bounds.outWidth / sampleSize, bounds.outHeight / sampleSize) > maxDimensionPx * 2) {
                sampleSize *= 2
            }

            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            val decoded = resolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, decodeOpts)
            } ?: return Result.failure(IllegalArgumentException("No se pudo leer la imagen."))

            // 3. Apply EXIF rotation if present
            val rotationDegrees = readExifRotation(context, uri)
            val rotated = if (rotationDegrees != 0f) {
                val matrix = Matrix().apply { postRotate(rotationDegrees) }
                val out = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
                if (out != decoded) decoded.recycle()
                out
            } else {
                decoded
            }

            // 4. Scale down to exact maxDimensionPx if larger
            val scaled = flattenOnWhite(scaleDownIfNeeded(rotated, maxDimensionPx))
            if (scaled != rotated) rotated.recycle()

            // 5. Compress JPEG from quality 80 down to 40 until Base64 <= MAX_BASE64_LENGTH
            var currentBitmap = scaled
            var quality = 80
            var encoded = ""
            while (quality >= 40) {
                val baos = ByteArrayOutputStream()
                currentBitmap.compress(Bitmap.CompressFormat.JPEG, quality, baos)
                val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                if (b64.length <= MAX_BASE64_LENGTH) {
                    encoded = b64
                    break
                }
                quality -= 10
            }

            // Final fallback resize if still oversized at quality 40
            if (encoded.isEmpty()) {
                val smaller = scaleDownIfNeeded(currentBitmap, 800)
                if (smaller != currentBitmap) {
                    currentBitmap.recycle()
                    currentBitmap = smaller
                }
                val baos = ByteArrayOutputStream()
                currentBitmap.compress(Bitmap.CompressFormat.JPEG, 40, baos)
                val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                if (b64.length > MAX_BASE64_LENGTH) {
                    currentBitmap.recycle()
                    return Result.failure(IllegalArgumentException("La imagen es demasiado grande. Intenta con otra foto."))
                }
                encoded = b64
            }

            val finalWidth = currentBitmap.width
            val finalHeight = currentBitmap.height
            currentBitmap.recycle()

            Result.success(
                CompressedPhoto(
                    base64 = encoded,
                    width = finalWidth,
                    height = finalHeight,
                    mime = "image/jpeg"
                )
            )
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    fun decodeBase64(base64: String): Bitmap? {
        if (base64.isBlank()) return null
        return runCatching {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }

    private fun readExifRotation(context: Context, uri: Uri): Float {
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val exif = ExifInterface(stream)
                when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } ?: 0f
        }.getOrDefault(0f)
    }

    /** JPEG no admite transparencia: un PNG transparente saldría con fondo negro. */
    private fun flattenOnWhite(bitmap: Bitmap): Bitmap {
        if (!bitmap.hasAlpha()) return bitmap
        val opaque = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
        Canvas(opaque).apply {
            drawColor(Color.WHITE)
            drawBitmap(bitmap, 0f, 0f, null)
        }
        return opaque
    }

    private fun scaleDownIfNeeded(bitmap: Bitmap, maxDim: Int): Bitmap {
        val longest = max(bitmap.width, bitmap.height)
        if (longest <= maxDim) return bitmap
        val ratio = maxDim.toFloat() / longest.toFloat()
        val targetW = (bitmap.width * ratio).roundToInt().coerceAtLeast(1)
        val targetH = (bitmap.height * ratio).roundToInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
    }
}
