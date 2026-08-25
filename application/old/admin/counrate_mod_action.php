<?php

include("../connection.php");

	if(isset($_POST['conmodifysub']))
	{
	$addrow=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addrow;$i++)

	{

	  $upsql="UPDATE t_country_price SET f_packtyp='".$_POST['stuff_'.$i]."',f_weight='".$_POST['weit_'.$i]."',f_rate='".$_POST['rate_'.$i]."' WHERE f_cpriceid='".$_POST['wid_'.$i]."'";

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