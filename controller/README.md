# AirAlert_IoT_Controller
Code for Raspberry Pi to use as the IoT controller for the project "AirAlert"

> !!!ATTENTION!!!
> All information about the currently implemented sensors is located iside [this](src/mqttTasks/sensorDevices) Directory

## Loading inside the IDE

This project was created with **PyCharm Community Edition** by JetBains. 
Just load the project and install all extensions recommended by the IDE assistant.

> !!!ATTENTION!!!
> An **initialization is needed anyway**!!!
> Check the further steps for more information.

## Installation and initialization

### Software

Make sure you have the following programs installed on your device:

- Python >= 3.11
- [uv](https://docs.astral.sh/uv/) — the dependency & environment manager

Install uv (Debian-based Linux like *RaspberryPi OS*):

    sudo apt update && sudo apt install python3
    curl -LsSf https://astral.sh/uv/install.sh | sh

After a successful installation, proceed at one of the next subsections **according to your case**.

#### 1. ANY platform

Create the hardened virtual environment and install all Python requirements
into it (`.venv`) with a **locked, reproducible** set of versions:

    uv sync

#### 2. ONLY Raspberry-Pi

On a Raspberry-Pi controller (the target platform the whole application
INITIALLY is created for), also install the hardware-only dependencies (sensor
drivers):

    uv sync --extra rpi

### Hardware

> !!! Attention !!!
> The Controller application **generally runs on every platform** where Python is installed.
> However, the full code is only executed on the Raspberry Pi, as all dependencies can only be installed there.
> Nevertheless, a dummy-mode application will run on any different computer architecture, so connection privileges, mqtt bridges and much more can be tested independently.

## Starting the program

The following steps will be **shown for the Linux** plattform. But on Windows, similar instructions should also work.

### Simple execution

First of all, clone the repository and install the initial exception.

Then obtain the per-session config archive — downloadable when registering a
controller or from its properties on the frontend web page (it contains
`config.toml`):

    wget [ZIP-URL] -O temp.zip && unzip temp.zip && rm temp.zip

To run this application for a single time, execute it inside the uv environment:

    uv run python main.py

### Execution on system boot

Normally, this software should operate since the controller operating system has started.
Therefore, a service registration is necessary.

Execute the following code inside the command line:

    sudo nano /etc/systemd/system/iot_controller.service

Add these lines to the newly created text file. **Edit the ExecStart and WorkingDirectory paths, if necessary**

    [Unit]
    Description=AirAlert IoT Controller software
    After=network.target

    [Service]
    ExecStart=/home/admin/IoT_controller/.venv/bin/python main.py
    WorkingDirectory=/home/admin/IoT_controller
    StandardOutput=inherit
    StandardError=inherit
    Restart=always
    User=admin

    [Install]
    WantedBy=multi-user.target

Then save the file (CTRL + O) and enable the service:

    chmod +x /home/admin/IoT_controller/main.py
    sudo systemctl enable iot_controller.service
    sudo systemctl start iot_controller.service

Now, the service should not only run, but execute at every startup (exaclty after the network connection is initialized).
For additional checks and insights into log messages and errors, use the following command:

    sudo systemctl status iot_controller.service


## Configuration

The central configuration file, saved under **config.toml**, consists of the
sections (TOML tables) listed below. The format matches the shared
`ControllerConfig` type, so the cloud generates it and the controller reads it
without drift.

> !!!ATTENTION!!!
> Even if not accessible or potentially incorrectly filled, the program **start normally**, without any hesitation.
> This is done by placing **default hard-coded values** inside erronous or missing places, while saving it after correction.

### mqtt

This section stores configuration values for the MQTT manager:

|     key          | description                               |
|:----------------:|:------------------------------------------|
|  username        | the username of the client account        |
|  password        | the password of the client account        |
|     id           | the id of the controller                  |
| path_rootca      | path to the root certificate file         |
| path_certificate | path to the main certificate file         |
| path_privatekey  | path to the unique key file for the client|
| use_tls          | state wheter certificate- or login-based  |
|    host          | the basic url to the mqtt server          |
|    port          | the port for accessing the mqtt task      |
