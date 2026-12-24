"""Imprime cuántas pruebas unitarias corrieron y falla si no corrió ninguna."""
import glob
import sys
import xml.etree.ElementTree as ET

total = failed = 0
for path in sorted(glob.glob("app/build/test-results/testDebugUnitTest/*.xml")):
    suite = ET.parse(path).getroot()
    for case in suite.iter("testcase"):
        total += 1
        problem = case.find("failure")
        if problem is None:
            problem = case.find("error")
        mark = "OK   " if problem is None else "FALLA"
        print(f"{mark} {case.get('classname').split('.')[-1]}.{case.get('name')}")
        if problem is not None:
            failed += 1
            lines = (problem.text or "").splitlines()
            message = [line for line in lines if not line.startswith("\tat ")]
            own_code = [line for line in lines if line.startswith("\tat com.example")]
            print("      " + "\n      ".join(message[:12] + own_code[:6]))
print(f"RESUMEN: {total} pruebas, {failed} con falla")
sys.exit(1 if failed or total == 0 else 0)
