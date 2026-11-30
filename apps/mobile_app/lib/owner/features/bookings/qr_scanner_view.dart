import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import 'package:zuruv/core/constants/tokens.dart';

/// Builds the live camera view. It calls [onCode] with the raw text of each QR code it reads.
/// A provider so tests can swap the real camera for a fake that "scans" on demand.
typedef QrScannerBuilder = Widget Function(BuildContext context, void Function(String code) onCode);

final qrScannerBuilderProvider = Provider<QrScannerBuilder>((ref) => (context, onCode) => CameraQrScanner(onCode: onCode));

/// The real camera. Asking for permission is done by the plugin the first time the camera starts;
/// if the user refuses (or the device has no usable camera) this shows a clear explanation instead.
class CameraQrScanner extends StatefulWidget {
  const CameraQrScanner({super.key, required this.onCode});

  final void Function(String code) onCode;

  @override
  State<CameraQrScanner> createState() => _CameraQrScannerState();
}

class _CameraQrScannerState extends State<CameraQrScanner> {
  late final MobileScannerController _controller = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
    facing: CameraFacing.back,
  );

  @override
  void dispose() {
    unawaited(_controller.dispose());
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) {
    for (final barcode in capture.barcodes) {
      final value = barcode.rawValue;
      if (value != null && value.isNotEmpty) {
        widget.onCode(value);
        return;
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        MobileScanner(
          controller: _controller,
          onDetect: _onDetect,
          errorBuilder: (context, error) => ScannerProblem(denied: error.errorCode == MobileScannerErrorCode.permissionDenied),
          placeholderBuilder: (_) => const ColoredBox(color: Colors.black),
        ),
        const IgnorePointer(child: _Viewfinder()),
      ],
    );
  }
}

/// Shown instead of the camera when it cannot be used.
class ScannerProblem extends StatelessWidget {
  const ScannerProblem({super.key, required this.denied});

  final bool denied;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ColoredBox(
      color: theme.colorScheme.surface,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(Gap.xxl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(denied ? Icons.no_photography_outlined : Icons.videocam_off_outlined, size: 56, color: theme.colorScheme.primary),
              const SizedBox(height: Gap.lg),
              Text(denied ? 'Camera access is needed' : 'The camera is not available', style: theme.textTheme.titleMedium, textAlign: TextAlign.center),
              const SizedBox(height: Gap.sm),
              Text(
                denied
                    ? 'Allow ZURUV to use the camera in your phone settings, then come back and scan again.'
                    : 'This device could not start the camera, so QR codes cannot be scanned here.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium,
              ),
              if (denied) ...[
                const SizedBox(height: Gap.xl),
                const FilledButton(onPressed: Geolocator.openAppSettings, child: Text('Open settings')),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _Viewfinder extends StatelessWidget {
  const _Viewfinder();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        width: 240,
        height: 240,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(Radii.card),
          border: Border.all(color: Colors.white, width: 3),
        ),
      ),
    );
  }
}
