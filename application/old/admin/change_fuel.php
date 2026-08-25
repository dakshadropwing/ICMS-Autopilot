<?php
include('../connection.php');
$id=$_REQUEST['id'];
$fuel=$_REQUEST['fuel'];
mysql_query("update t_vendor_details set f_fuel='$fuel' where f_vendor_id='$id' ");
?>