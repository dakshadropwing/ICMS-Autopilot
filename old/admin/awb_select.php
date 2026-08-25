<?php 
header ("Content-type:text/xml");
include("../connection.php");
        $id=$_GET['id'];
		

        
		 $qry1="Select * from t_booknumber where f_bookid='$id'" ;
		 $sql=mysql_query($qry1);
		 $rws=mysql_fetch_array($sql);
	     $agid=$rws['f_bkid'];
		if(qry1)
		{
		      $re="select * from t_booklet where f_bkid='$agid'";
		      $s=mysql_query($re);
			  $r=mysql_fetch_array($s);
			  $vid=$r['f_vendor'];
			  
			  
			  
			  $rerr="select * from t_vendor_details where f_vendor_id ='$vid'";
		      $srr=mysql_query($rerr);
		 
	     echo "<fields>";
				while($rrr=mysql_fetch_array($srr))
				{
					echo "<entry>";
					echo "<id>". $rrr['f_vendor_id']. "</id>";
					echo "<name>".$rrr['f_vendor']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
		  }
					 
				
?>