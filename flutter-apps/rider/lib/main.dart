import 'package:flutter/material.dart';

void main() {
  runApp(const CholvoRiderBootstrap());
}

/// Temporary migration bootstrap only. Rider diagnostics, background GPS and push
/// notification behavior must be ported and tested before replacing the legacy app.
class CholvoRiderBootstrap extends StatelessWidget {
  const CholvoRiderBootstrap({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CHOLVO Rider',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF123B66)),
        useMaterial3: true,
      ),
      home: const _BootstrapScreen(),
    );
  }
}

class _BootstrapScreen extends StatelessWidget {
  const _BootstrapScreen();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.two_wheeler, size: 56),
              SizedBox(height: 16),
              Text('CHOLVO Rider', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
              SizedBox(height: 8),
              Text('Flutter migration foundation — rider native features are not ported yet.'),
            ],
          ),
        ),
      ),
    );
  }
}
