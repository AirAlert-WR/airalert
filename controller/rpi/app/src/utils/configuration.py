from abc import ABC


class AbstractConfigurable(ABC):
    """
    ABSTRACT: Class for providing a key-value configuration environment
    """

    def __init__(self, config: dict[str, any]) -> None:
        """
        Constructor
        :param config: the config section
        """
        # Filter the config for the own section and pack it
        self._config = self.mod_config(config)

    @classmethod
    def section(cls) -> str:
        """
        :return: the section string for the global key-value configuration
        """
        pass

    @classmethod
    def mod_config(cls, loaded_config: dict[str, any]) -> dict[str, any]:
        """
        Method for replacing values of an input configuration with valid (default) ones
        :param loaded_config: the input dictionary
        :return: a configuration dictionary
        """
        pass


import tomllib
import tomli_w


class GlobalConfiguration:
    """
    Class for reading and writing a whole persistent configuration file.

    The on-disk format is TOML (each configurable's section becomes a table),
    which preserves native types (bool/int/str) — matching the shared
    ``ControllerConfig`` type used across cloud and controller.
    """

    def __init__(self, filename: str = "config.toml") -> None:
        """
        Custom constructor
        :param filename: path to the configuration file
        """
        # Save the file name
        self._filename = filename
        # Load the configuration (empty if the file does not exist yet)
        self._data: dict[str, dict[str, any]] = {}
        try:
            with open(self._filename, "rb") as config_file:
                self._data = tomllib.load(config_file)
        except FileNotFoundError:
            self._data = {}

    def for_configurable(self, configurable: type[AbstractConfigurable]) -> dict[str, any]:
        """
        Method for obtaining a configuration dictionary for a specific object
        :param configurable: the type of the configurable object
        :return: NON-EMPTY dictionary
        """
        section = configurable.section()
        # Return empty dict if associated section not found, else the found table
        return dict(self._data.get(section, {}))

    def correct_configuration(self, list_of_configurables: list[type[AbstractConfigurable]]) -> None:
        """
        Method for replacing / completing the loaded configuration for configurable objects
        :param list_of_configurables: A list of typed configurable classes to save
        """
        # Do for all given entries
        for configurable in list_of_configurables:
            # Load the current config for the according object
            config = self.for_configurable(configurable)
            # Perform the checking procedure
            self._data[configurable.section()] = configurable.mod_config(config)

    def save(self) -> None:
        """
        Method for saving the configuration entries to the originally loaded file
        """
        with open(self._filename, "wb") as config_file:
            tomli_w.dump(self._data, config_file)
