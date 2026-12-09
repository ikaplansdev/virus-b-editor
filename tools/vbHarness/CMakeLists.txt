cmake_minimum_required(VERSION 3.10)
project(vbHarness)
add_executable(vbHarness vbHarness.cpp)
target_link_libraries(vbHarness PUBLIC virusLib)
