@echo off
rem Kept only for muscle memory: this used to start a copy from out\ that the
rem build scripts no longer refresh, which is one of the ways an outdated
rem window got started. There is exactly one supported way to start OpenMix
rem now - run.bat rebuilds from src\ and then launches the fresh build - so
rem this script simply delegates to it.
call "%~dp0run.bat"
