import uiautomator2 as u2

def dump_ui_xml(device_ip=None, output_file="ui_dump.xml"):
    """
    Dumps the current UI hierarchy from an Android device using uiautomator2.
    
    :param device_ip: Device serial (USB) or IP:port (e.g., "192.168.0.101:5555")
    :param output_file: File path to save the XML dump
    """
    # Connect to device
    if device_ip:
        d = u2.connect(device_ip)  # Connect via IP
    else:
        d = u2.connect()  # Connect to the first available device (USB)

    # Get the UI XML
    xml = d.dump_hierarchy()

    # Save to file
    with open(output_file, "w", encoding="utf-8") as f:
        f.write(xml)

    print(f"[+] UI dump saved to {output_file}")


if __name__ == "__main__":
    # Example: USB connected device
    dump_ui_xml()

    # Example: Network connected device
    # dump_ui_xml("192.168.0.101:5555", "network_ui_dump.xml")