#!/bin/sh
# Starts one scenario for evidently: `go run` its package. Without Go on the
# machine the scenario can't run here, which evidently's convention is exit 77,
# with the reason on the last line.
command -v go >/dev/null 2>&1 || { echo "go is not installed"; exit 77; }
exec go run "./scenarios/$1"
