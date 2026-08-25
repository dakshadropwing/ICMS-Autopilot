<?php

include("../connection.php");

	if(isset($_POST['zonconmodify']))
	{
	$addrow=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addrow;$i++)

	{

	  $upsql="UPDATE t_zone_country SET f_zocountry='".$_POST['stuff_'.$i]."' WHERE f_conid='".$_POST['wid_'.$i]."'";

	 $upitem=mysql_query($upsql) or die(mysql_error());

	 }
	
	if($upitem)
	{
	 $res="Record Updated Successfully...";
	}
	 else
	 {
	 $res="Record Updated Failed...";
	 }
}
 ?>